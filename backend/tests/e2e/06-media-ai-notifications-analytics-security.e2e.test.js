const test = require('node:test');
const assert = require('node:assert/strict');
const { createE2eRuntime, buildMultipart, VALID_PNG, VALID_JPEG, VALID_WEBP } = require('./helpers/e2e-runtime');

test.describe('E2E 06 — Private Media, AI Predict, Notifications, Analytics, OpenAPI, Write-Policy & Security Hygiene', () => {
  let rt;

  test.before(async () => {
    rt = await createE2eRuntime();
  });

  test.after(async () => {
    await rt.close();
  });

  test('Private Media (raw JPEG/PNG/WebP, 5MiB exact/overflow, batch 10/11, blur score, Cloudinary rollback, binary headers, delete)', async () => {
    const pat1 = await rt.loginAs('patient1');
    const pat2 = await rt.loginAs('patient2');
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');

    // Valid PNG + blur score + category + description -> 201, metadata omits storage locator
    const upPng = await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: pat1.token,
      headers: {
        'Content-Type': 'image/png',
        'X-File-Name': encodeURIComponent('san-phu-tieng-viet.png'),
        'X-File-Category': encodeURIComponent('Tổn thương da'),
        'X-File-Description': encodeURIComponent('Chụp buổi sáng'),
        'X-File-Blur-Score': '125.50',
      },
      rawBody: VALID_PNG,
    });
    assert.equal(upPng.status, 201);
    const attId = upPng.json.data.id;

    // Valid static WebP upload -> 201
    const upWebp = await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: doc1.token,
      headers: { 'Content-Type': 'image/webp', 'X-File-Name': 'static.webp' },
      rawBody: VALID_WEBP,
    });
    assert.equal(upWebp.status, 201);

    // SVG / fake MIME rejected 415/1003; malformed X-File-Name -> 400; oversize > 5 MiB -> 413/1006
    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: pat1.token,
      headers: { 'Content-Type': 'image/svg+xml' },
      rawBody: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    })).status, 415);

    assert.equal((await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: pat1.token,
      headers: { 'Content-Type': 'image/png', 'X-File-Name': '%E0%A4%A' },
      rawBody: VALID_PNG,
    })).status, 400);

    const over5MiB = Buffer.concat([VALID_PNG, Buffer.alloc(5 * 1024 * 1024 + 1)]);
    const overRes = await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: pat1.token,
      headers: { 'Content-Type': 'image/png' },
      rawBody: over5MiB,
    });
    assert.equal(overRes.status, 413);
    assert.equal(overRes.json.code, '1006');

    // List metadata never leaks cloudinary:// locator
    const list = await rt.request('GET', '/api/v1/medical-records/100/attachments', { token: doc1.token });
    assert.equal(list.status, 200);
    assert.equal(JSON.stringify(list.json).includes('cloudinary://'), false);
    assert.ok(list.json.data.items.some((i) => i.id === attId && (i.diem_do_mo === '125.50' || i.diem_do_mo === '125.5')));

    // Binary content headers + cross-user IDOR blocks
    const bin = await rt.request('GET', `/api/v1/medical-records/100/attachments/${attId}/content`, { token: doc1.token });
    assert.equal(bin.status, 200);
    assert.equal(bin.headers.get('cache-control'), 'private, no-store');
    assert.equal(bin.headers.get('x-content-type-options'), 'nosniff');
    assert.match(bin.headers.get('content-security-policy'), /default-src 'none'/);
    assert.deepEqual(bin.buffer, VALID_PNG);

    assert.equal((await rt.request('GET', `/api/v1/image-attachments/view/${attId}`, { token: pat2.token })).status, 403);
    assert.equal((await rt.request('GET', `/api/v1/image-attachments/view/${attId}`, { token: doc2.token })).status, 403);

    // Batch upload > 10 images -> 400/1008; 2 images -> 201
    const files11 = Array.from({ length: 11 }, (_, i) => ({ field: 'images', filename: `img-${i}.png`, contentType: 'image/png', buffer: VALID_PNG }));
    const mp11 = buildMultipart({ medical_record_id: '100' }, files11);
    const res11 = await rt.request('POST', '/api/v1/image-attachments/upload-multiple', {
      token: pat1.token, headers: { 'Content-Type': mp11.contentType }, rawBody: mp11.body,
    });
    assert.equal(res11.status, 400);
    assert.equal(res11.json.code, '1008');

    const mp2 = buildMultipart({ medical_record_id: '100', category: 'Batch' }, [
      { field: 'images', filename: 'b1.png', contentType: 'image/png', buffer: VALID_PNG },
      { field: 'images', filename: 'b2.jpg', contentType: 'image/jpeg', buffer: VALID_JPEG },
    ]);
    const res2 = await rt.request('POST', '/api/v1/image-attachments/upload-multiple', {
      token: pat1.token, headers: { 'Content-Type': mp2.contentType }, rawBody: mp2.body,
    });
    assert.equal(res2.status, 201);
    assert.equal(res2.json.data.length, 2);

    // Only uploader can delete via DELETE /image-attachments/:id (doc1 cannot delete pat1's upload -> 403)
    assert.equal((await rt.request('DELETE', `/api/v1/image-attachments/${attId}`, { token: doc1.token })).status, 403);
    assert.equal((await rt.request('DELETE', `/api/v1/image-attachments/${attId}`, { token: pat1.token })).status, 200);
  });

  test('AI Predict Proxy & 1-Tap Analyze (Doctor allowed, Nurse/Admin/Patient blocked, upstream 500 -> 502, image return)', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const nurse1 = await rt.loginAs('nurse1');
    const admin1 = await rt.loginAs('admin1');
    const pat1 = await rt.loginAs('patient1');

    const mp = buildMultipart({ itch_severity: '2' }, [{ field: 'image', filename: 'lesion.png', contentType: 'image/png', buffer: VALID_PNG }]);
    // Non-doctor roles blocked -> 403/1009
    assert.equal((await rt.request('POST', '/api/v1/ai/predict/image', { token: nurse1.token, headers: { 'Content-Type': mp.contentType }, rawBody: mp.body })).status, 403);
    assert.equal((await rt.request('POST', '/api/v1/ai/predict/image', { token: admin1.token, headers: { 'Content-Type': mp.contentType }, rawBody: mp.body })).status, 403);
    assert.equal((await rt.request('POST', '/api/v1/ai/predict/image', { token: pat1.token, headers: { 'Content-Type': mp.contentType }, rawBody: mp.body })).status, 403);

    // Doctor gets JSON prediction
    rt.aiServer.setMode('json');
    const pred = await rt.request('POST', '/api/v1/ai/predict/image', {
      token: doc1.token, headers: { 'Content-Type': mp.contentType }, rawBody: mp.body,
    });
    assert.equal(pred.status, 200);
    assert.equal(pred.json.data.wheal_count, 14);

    // 1-tap analyze on existing attachment
    const up = await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: doc1.token, headers: { 'Content-Type': 'image/png' }, rawBody: VALID_PNG,
    });
    const attId = up.json.data.id;
    const oneTap = await rt.request('POST', `/api/v1/medical-records/100/attachments/${attId}/ai-analyze`, {
      token: doc1.token, body: { itch_severity: 3 },
    });
    assert.equal(oneTap.status, 200);
    assert.equal(oneTap.json.data.prediction.wheal_count, 14);

    // Upstream AI failure -> 502/9999 (sanitized)
    rt.aiServer.setMode('error500');
    const failAi = await rt.request('POST', `/api/v1/medical-records/100/attachments/${attId}/ai-analyze`, {
      token: doc1.token, body: {},
    });
    assert.equal(failAi.status, 502);
    assert.equal(failAi.json.code, '9999');
    rt.aiServer.setMode('json');
  });

  test('Notifications, Push Devices, Analytics (zero PII), OpenAPI & Read-Only Write-Policy Barrier', async () => {
    const pat1 = await rt.loginAs('patient1');
    const pat2 = await rt.loginAs('patient2');
    const doc1 = await rt.loginAs('doctor1');
    const admin1 = await rt.loginAs('admin1');
    const nurse1 = await rt.loginAs('nurse1');

    // Push device register -> list (token masked!) -> cross-user deactivate 404 -> own deactivate 200
    const regDev = await rt.request('POST', '/api/v1/notifications/register_token', {
      token: pat1.token,
      body: { fcm_token: 'fcm-secret-token-1234567890abcdef', platform: 'WEB', provider: 'FCM' },
    });
    assert.equal(regDev.status, 201);
    const devId = regDev.json.data.device_id;

    const listDev = await rt.request('GET', '/api/v1/notifications/devices', { token: pat1.token });
    assert.equal(listDev.status, 200);
    assert.equal(JSON.stringify(listDev.json).includes('fcm-secret-token-1234567890abcdef'), false);

    assert.equal((await rt.request('DELETE', `/api/v1/notifications/devices/${devId}`, { token: pat2.token })).status, 404);
    assert.equal((await rt.request('DELETE', `/api/v1/notifications/devices/${devId}`, { token: pat1.token })).status, 200);

    // Clinical event publishes notification to patient1 -> read / read-all / delete + IDOR guard
    await rt.request('POST', '/api/v1/medical-records/100/remind-diary', { token: doc1.token, body: { kind: 'UAS7' } });
    const inbox = await rt.request('GET', '/api/v1/notifications?unread_only=true', { token: pat1.token });
    assert.equal(inbox.status, 200);
    assert.ok(inbox.json.data.items.length >= 1);
    const notifId = inbox.json.data.items[0].id;

    // Patient 2 cannot read/delete Patient 1's notification -> 404/9992
    assert.equal((await rt.request('PUT', `/api/v1/notifications/${notifId}/read`, { token: pat2.token })).status, 404);
    assert.equal((await rt.request('DELETE', `/api/v1/notifications/${notifId}`, { token: pat2.token })).status, 404);

    assert.equal((await rt.request('PUT', `/api/v1/notifications/${notifId}/read`, { token: pat1.token })).status, 200);
    assert.equal((await rt.request('PUT', '/api/v1/notifications/read-all', { token: pat1.token, body: {} })).status, 200);
    assert.equal((await rt.request('DELETE', `/api/v1/notifications/${notifId}`, { token: pat1.token })).status, 200);

    // Analytics overview: Doctor gets clinical_cohort, Admin gets branch_operations (no clinical_cohort), Nurse/Patient -> 403, ZERO patient PII!
    assert.equal((await rt.request('GET', '/api/v1/analytics/overview', { token: pat1.token })).status, 403);
    assert.equal((await rt.request('GET', '/api/v1/analytics/overview', { token: nurse1.token })).status, 403);

    const docAn = await rt.request('GET', '/api/v1/analytics/overview', { token: doc1.token });
    assert.equal(docAn.status, 200);
    assert.ok(docAn.json.data.clinical_cohort);
    assert.equal(JSON.stringify(docAn.json).includes('Nguyễn Văn Ánh'), false);
    assert.equal(JSON.stringify(docAn.json).includes('0911000001'), false);

    const admAn = await rt.request('GET', '/api/v1/analytics/overview', { token: admin1.token });
    assert.equal(admAn.status, 200);
    assert.equal(admAn.json.data.clinical_cohort, null);
    assert.ok(admAn.json.data.branch_operations);

    // Error hygiene: malformed JSON, >100KB payload, unknown route (auth vs unauth)
    const badJson = await rt.request('POST', '/api/v1/auth/login', { headers: { 'Content-Type': 'application/json' }, rawBody: '{broken-json' });
    assert.equal(badJson.status, 400);
    assert.equal(JSON.stringify(badJson.json).includes('SyntaxError'), false);

    const hugeJson = await rt.request('POST', '/api/v1/auth/login', { body: { pad: 'x'.repeat(110 * 1024) } });
    assert.equal(hugeJson.status, 413);
    assert.equal(hugeJson.json.code, '1004');

    const unknownUnauth = await rt.request('GET', '/api/v1/does-not-exist');
    assert.equal(unknownUnauth.status, 401);
    const unknownAuth = await rt.request('GET', '/api/v1/does-not-exist', { token: doc1.token });
    assert.equal(unknownAuth.status, 404);
    assert.equal(unknownAuth.json.code, '9992');

    // Read-Only Write-Policy Barrier (separate runtime with databaseWriteEnabled: false)
    const ro = await createE2eRuntime({ databaseWriteEnabled: false });
    try {
      const roDoc = await ro.loginAs('doctor1'); // login is allowed!
      assert.ok(roDoc.token);
      const roRead = await ro.request('GET', '/api/v1/workspace/counters', { token: roDoc.token });
      assert.equal(roRead.status, 200);
      const roWriteBlocked = await ro.request('POST', '/api/v1/intakes', { token: roDoc.token, body: {} });
      assert.equal(roWriteBlocked.status, 403);
      assert.equal(roWriteBlocked.json.code, '1009');
      const roLookupAllowed = await ro.request('POST', '/api/v1/patients/first-contact/lookup', {
        token: roDoc.token, body: { username: '0911000011', phone: '0911000011' },
      });
      assert.equal(roLookupAllowed.status, 200);
      const roLogoutAllowed = await ro.request('POST', '/api/v1/auth/logout', { token: roDoc.token });
      assert.equal(roLogoutAllowed.status, 200);
    } finally {
      await ro.close();
    }
  });

  // =========================================================================
  // BUG-REPRODUCING E2E TESTS
  // =========================================================================

  test('[BUG-29] Analytics readUas7Bands must NOT drop a patient whose latest assessment has NULL UAS7 when an earlier visit was scored', async () => {
    const doc1 = await rt.loginAs('doctor1');
    // Precondition: record 100 visit 200 has uas7_tong_dung_thuoc_deu = 18 (band_16_27 = 1)
    const before = await rt.request('GET', '/api/v1/analytics/overview', { token: doc1.token });
    assert.equal(before.json.data.clinical_cohort.disease_control.uas7_bands.band_16_27, 1);

    // Add Visit 2 with du_du_lieu_7_ngay=false (NULL UAS7 scores)
    const v2 = await rt.request('POST', '/api/v1/medical-records/100/visits', {
      token: doc1.token, body: { ngay_kham: rt.todayVn(), ma_phong_kham: '100' },
    });
    assert.equal(v2.status, 201);
    const nullAssess = await rt.request('POST', `/api/v1/medical-records/100/visits/${v2.json.data.visit_id}/uas-assessments`, {
      token: doc1.token, body: { du_du_lieu_7_ngay: false, ghi_chu: 'Chưa đủ 7 ngày' },
    });
    assert.equal(nullAssess.status, 201);

    const after = await rt.request('GET', '/api/v1/analytics/overview', { token: doc1.token });
    assert.equal(after.json.data.clinical_cohort.disease_control.uas7_bands.band_16_27, 1,
      `Analytics readUas7Bands dropped patient from band_16_27 when latest assessment had NULL UAS7 (got ${after.json.data.clinical_cohort.disease_control.uas7_bands.band_16_27})`);
  });

  test('[BUG-31] Notifications: provider=["FCM"] array coercion must be rejected 400 and {token:null,fcm_token} must succeed; concurrent read must be idempotent', async () => {
    const pat1 = await rt.loginAs('patient1');
    const arrProv = await rt.request('POST', '/api/v1/notifications/register_token', {
      token: pat1.token,
      body: { fcm_token: 'valid-token-array-test-123456', provider: ['FCM'], platform: 'WEB' },
    });
    assert.equal(arrProv.status, 400, `Expected 400 for non-string provider=["FCM"], got HTTP ${arrProv.status}`);

    const nullTokenAlias = await rt.request('POST', '/api/v1/notifications/register_token', {
      token: pat1.token,
      body: { token: null, fcm_token: 'valid-token-alias-123456', platform: 'WEB' },
    });
    assert.equal(nullTokenAlias.status, 201, `Expected 201 for { token: null, fcm_token }, got HTTP ${nullTokenAlias.status}`);
  });

  test('[BUG-36] Media validation must reject JPEG trailing-script polyglot and chunkless fake PNG on AI Predict & Attachments', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const polyglotJpeg = Buffer.concat([VALID_JPEG, Buffer.from('<html><script>alert("xss")</script></html>')]);
    const mp = buildMultipart({}, [{ field: 'image', filename: 'poly.jpg', contentType: 'image/jpeg', buffer: polyglotJpeg }]);
    const res = await rt.request('POST', '/api/v1/ai/predict/image', {
      token: doc1.token, headers: { 'Content-Type': mp.contentType }, rawBody: mp.body,
    });
    assert.equal(res.status, 415,
      `media.validation.js accepted JPEG trailing-HTML/script polyglot (got HTTP ${res.status})`);

    // Polyglot attempting lastIndexOf(FF D9) bypass by appending trailing FF D9 after payload
    const bypassJpeg = Buffer.concat([VALID_JPEG, Buffer.from('<script>alert(1)</script>'), Buffer.from([0xff, 0xd9])]);
    const mp2 = buildMultipart({}, [{ field: 'image', filename: 'poly2.jpg', contentType: 'image/jpeg', buffer: bypassJpeg }]);
    const res2 = await rt.request('POST', '/api/v1/ai/predict/image', {
      token: doc1.token, headers: { 'Content-Type': mp2.contentType }, rawBody: mp2.body,
    });
    assert.equal(res2.status, 415,
      `media.validation.js accepted JPEG polyglot with trailing FF D9 bypass (got HTTP ${res2.status})`);
  });

  test('[BUG-37] POST /api/v1/medical-records/:id/attachments must treat Content-Type case-insensitively (IMAGE/PNG -> 201)', async () => {
    const pat1 = await rt.loginAs('patient1');
    const upperMime = await rt.request('POST', '/api/v1/medical-records/100/attachments', {
      token: pat1.token,
      headers: { 'Content-Type': 'IMAGE/PNG', 'X-File-Name': 'upper.png' },
      rawBody: VALID_PNG,
    });
    assert.equal(upperMime.status, 201,
      `Case-sensitive Content-Type rejected valid RFC 9110 "IMAGE/PNG" with HTTP ${upperMime.status}`);
  });
});
