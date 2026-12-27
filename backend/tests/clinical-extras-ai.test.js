const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createApp } = require('../src/app/app');
const { createSheetMediaRouter } = require('../src/modules/media/sheet-media.routes');
const { createSheetRecordRouters } = require('../src/modules/clinical/sheet-records.routes');
const { createSheetPrescriptionRouter } = require('../src/modules/clinical/sheet-prescriptions.routes');
const { createClinicalRouter } = require('../src/modules/clinical/clinical.routes');
const { createCapacity } = require('../src/modules/media/capacity');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLzQAAAAASUVORK5CYII=', 'base64');
const SECRET = 'test-secret-for-clinical-extras-ai-32chars!';

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

test('publishPatientNotification validates 5 seeded category codes, no-ops when patient lacks taikhoan, and fires on record accept & prescription create', async (t) => {
  const { publishPatientNotification, NOTIFICATION_TYPES } = require('../src/modules/notifications/notifications.publisher');
  assert.deepEqual(
    [...NOTIFICATION_TYPES].sort(),
    ['DON_THUOC', 'HE_THONG', 'KET_QUA_CAN_LAM_SANG', 'NHAC_NHAT_KY', 'NHAC_TAI_KHAM'],
  );

  // Unrecognised category throws immediately
  await assert.rejects(
    publishPatientNotification({ query: async () => ({ rows: [] }) }, {
      patientId: '3',
      type: 'INVENTED_CODE',
      title: 'Test',
    }),
    /Unsupported notification type/,
  );

  // Patient without active taikhoan -> clean no-op returning null
  const noAccountRes = await publishPatientNotification(
    { query: async () => ({ rows: [] }) },
    { patientId: '3', type: 'HE_THONG', title: 'Ho so duoc tiep nhan' },
  );
  assert.equal(noAccountRes, null);

  // End-to-end: accepting a record (HE_THONG) and creating a prescription (DON_THUOC) emit thongbao rows
  const insertedNotifications = [];
  const run = async (sql, values = []) => {
    if (sql.includes('FROM public.taikhoan') && sql.includes('ma_nguoi = $1')) {
      return { rows: [{ id: '30' }] };
    }
    if (sql.includes('INSERT INTO public.thongbao')) {
      insertedNotifications.push({ sql, values });
      return { rows: [{ id: String(100 + insertedNotifications.length) }] };
    }
    if (sql.includes('FROM public.phienkham v WHERE v.ma_ho_so = $1 LIMIT 1')) return { rows: [] };
    if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '5', patient_id: '3', kind: 'MAN', status: 'draft' }] };
    if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) return { rows: [{ id: '5', patient_id: '3', status: 'in_progress' }] };
    if (sql.includes('ORDER BY v.lan_kham_thu DESC')) return { rows: [{ id: '9', doctor_id: '2' }] };
    if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '9', loai_benh_an: 'MAN', ngay_kham: '2026-12-16' }] };
    if (sql.includes('FROM public.nhanvien')) return { rows: [{ branch_id: '1' }] };
    if (sql.includes('INSERT INTO public.phienkham')) return { rows: [{ visit_id: '9' }] };
    if (sql.startsWith('INSERT INTO public.donthuoc')) return { rows: [{ id: '31' }] };
    if (sql.includes('FROM public.donthuoc d JOIN')) {
      return { rows: [{ prescription_id: '31', medical_record_id: '5', created_by: '2', note: 'Uong sau an', created_at: new Date('2026-12-16T03:00:00Z') }] };
    }
    if (sql.includes('FROM public.chitietdonthuoc')) {
      return { rows: [{ prescription_item_id: '71', medicine_name: 'Bilastine 20mg', dosage: '1 vien', duration: '14 ngay' }] };
    }
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si' }; next(); };
  const authorize = () => (_req, _res, next) => next();

  const app = express();
  app.use(express.json());
  app.use('/medical_records', createSheetRecordRouters({ pool, authenticate, authorize, patientSignupRoleId: '4' }).records);
  app.use('/prescriptions', createSheetPrescriptionRouter({ pool, authenticate, authorize }));
  app.use(errorHandler);

  const base = await serve(t, app);
  const accRes = await fetch(`${base}/medical_records/5/accept`, { method: 'POST' });
  assert.equal(accRes.status, 200);

  const rxRes = await fetch(`${base}/prescriptions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      medical_record_id: '5',
      note: 'Uong sau an',
      items: [{ medicine_name: 'Bilastine 20mg', dosage: '1 vien', duration: '14 ngay' }],
    }),
  });
  assert.equal(rxRes.status, 201);

  assert.equal(insertedNotifications.length, 2);
  assert.equal(insertedNotifications[0].values[0], '30');
  assert.equal(insertedNotifications[0].values[1], 'HE_THONG');
  assert.equal(insertedNotifications[1].values[1], 'DON_THUOC');
});

test('POST /image-attachments/upload accepts category & description while still rejecting question_id', async (t) => {
  const stored = [];
  const storage = {
    newId: () => 'mayday/12345678-1234-4234-8234-123456789abc',
    async upload(buffer, info, id) {
      return { locator: `cloudinary://synthetic/image/authenticated/${id}.png`, format: 'png', bytes: buffer.length, mime: info.mime };
    },
    async destroy() {},
  };
  const run = async (sql, values = []) => {
    if (sql.startsWith('SELECT h.ma_benh_nhan::text AS patient_id')) return { rows: [{ patient_id: '3', kind: 'MAN', status: 'in_progress' }] };
    if (sql.includes('FROM public.hosobenhan h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '3' }] };
    if (sql.startsWith('INSERT INTO public.tepdinhkem')) {
      stored.push(values);
      return { rows: [{ id: '31' }] };
    }
    if (sql.includes('FROM public.tepdinhkem t WHERE t.ma_tep_dinh_kem = $1')) {
      return {
        rows: [{
          id: '31',
          user_id: '30',
          medical_record_id: '21',
          file_name: 'lesion.png',
          file_type: 'png',
          category: stored[0]?.[6] ?? null,
          description: stored[0]?.[7] ?? null,
          created_at: new Date('2026-12-16T03:00:00Z'),
        }],
      };
    }
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = { account_id: '30', patient_id: '3', person_id: '3' }; next(); };
  const authorize = () => (_req, _res, next) => next();

  const app = express();
  app.use('/image-attachments', createSheetMediaRouter({ pool, mediaStorage: storage, authenticate, authorize, capacity: createCapacity() }));
  app.use(errorHandler);
  const base = await serve(t, app);

  const okFd = new FormData();
  okFd.append('medical_record_id', '21');
  okFd.append('category', 'TON_THUONG');
  okFd.append('description', 'Vùng cổ tay trái');
  okFd.append('file', new Blob([PNG], { type: 'image/png' }), 'lesion.png');
  const okRes = await fetch(`${base}/image-attachments/upload`, { method: 'POST', body: okFd });
  const okBody = await okRes.json();
  assert.deepEqual([okRes.status, okBody.code], [201, '1000']);
  assert.equal(okBody.data.category, 'TON_THUONG');
  assert.equal(okBody.data.description, 'Vùng cổ tay trái');

  // question_id remains rejected with 400 / 1004
  const badFd = new FormData();
  badFd.append('medical_record_id', '21');
  badFd.append('question_id', '5');
  badFd.append('file', new Blob([PNG], { type: 'image/png' }), 'lesion.png');
  const badRes = await fetch(`${base}/image-attachments/upload`, { method: 'POST', body: badFd });
  assert.equal(badRes.status, 400);
});

test('POST /medical-records/:id/visits/:visitId/uas-assessments persists danhgiamucdohoatdongbenh and enforces 0..21 / 0..42 bounds', async (t) => {
  const inserts = [];
  const run = async (sql, values = []) => {
    if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '3' }] };
    if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '9', loai_benh_an: 'MAN', ngay_kham: '2026-12-16' }] };
    if (sql.includes('INSERT INTO public.danhgiamucdohoatdongbenh')) {
      inserts.push(values);
      return { rows: [{ assessment_id: '77', visit_id: '9' }] };
    }
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si' }; next(); };
  const authorize = () => (_req, _res, next) => next();

  const app = express();
  app.use(express.json());
  app.use('/api/v1', createClinicalRouter({ pool, authenticate, authorize }));
  app.use(errorHandler);
  const base = await serve(t, app);

  // Out-of-bounds HSS7 (>21) -> 400 / 1004
  const bad = await fetch(`${base}/api/v1/medical-records/21/visits/9/uas-assessments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hss7_san_phu_dung_thuoc_deu: 25 }),
  });
  assert.equal(bad.status, 400);

  // Valid assessment -> 201
  const good = await fetch(`${base}/api/v1/medical-records/21/visits/9/uas-assessments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      du_du_lieu_7_ngay: true,
      hss7_san_phu_dung_thuoc_deu: 10,
      iss7_ngua_dung_thuoc_deu: 12,
      uas7_tong_dung_thuoc_deu: 22,
      ghi_chu: 'Đáp ứng một phần với kháng histamine liều chuẩn',
    }),
  });
  const goodBody = await good.json();
  assert.deepEqual([good.status, goodBody.code], [201, '1000']);
  assert.deepEqual(goodBody.data, { assessment_id: '77', record_id: '21', visit_id: '9' });
  assert.equal(inserts.length, 1);
});

test('BUG-02: POST /medical-records/:id/visits/:visitId/uas-assessments rejects duplicate assessment for same visit with 409', async (t) => {
  let exists = false;
  const inserts = [];
  const run = async (sql, values = []) => {
    if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '21', status: 'in_progress', loai_benh_an: 'MAN', patient_id: '3' }] };
    if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '9', loai_benh_an: 'MAN', ngay_kham: '2026-12-16' }] };
    if (sql.includes('FROM public.danhgiamucdohoatdongbenh')) return { rows: [{ exists }] };
    if (sql.includes('INSERT INTO public.danhgiamucdohoatdongbenh')) {
      inserts.push(values);
      exists = true;
      return { rows: [{ assessment_id: '77', visit_id: '9' }] };
    }
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si' }; next(); };
  const authorize = () => (_req, _res, next) => next();

  const app = express();
  app.use(express.json());
  app.use('/api/v1', createClinicalRouter({ pool, authenticate, authorize }));
  app.use(errorHandler);
  const base = await serve(t, app);
  const body = JSON.stringify({ uas7_tong_dung_thuoc_deu: 10 });

  const first = await fetch(`${base}/api/v1/medical-records/21/visits/9/uas-assessments`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
  });
  assert.equal(first.status, 201);

  const dup = await fetch(`${base}/api/v1/medical-records/21/visits/9/uas-assessments`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
  });
  const dupBody = await dup.json();
  assert.deepEqual([dup.status, dupBody.code], [409, pc('2003')]);
  assert.equal(inserts.length, 1);
});

test('POST /api/v1/ai/predict/image validates itch_severity (9003), returns 503 (9002) when unconfigured, and streams image/JSON when configured', async (t) => {
  const { createAiPredictRouter } = require('../src/modules/integrations/ai-predict.routes');
  const { readAiConfig } = require('../src/config/env');

  assert.equal(readAiConfig({}, 'Z:/nonexistent-env'), null);
  assert.deepEqual(
    readAiConfig({ AI_PREDICT_URL: 'https://ai.internal.example/predict', AI_PREDICT_TIMEOUT_MS: '4000' }, 'Z:/nonexistent-env'),
    { predictUrl: 'https://ai.internal.example/predict', timeoutMs: 4000 },
  );

  // createApp mounts /api/v1/ai behind JWT auth (unauthenticated -> 401/9998)
  const mountedApp = createApp({
    pool: { query: async () => ({ rows: [] }) },
    authConfig: { jwtSecret: SECRET },
    databaseWriteEnabled: true,
  });
  const mountedBase = await serve(t, mountedApp);
  const unauthRes = await fetch(`${mountedBase}/api/v1/ai/predict/image`, { method: 'POST' });
  assert.deepEqual([unauthRes.status, (await unauthRes.json()).code], [401, pc('3003')]);

  const authenticate = (req, _res, next) => { req.auth = { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si', permissions: ['manage_medical_records'] }; next(); };
  const authorize = () => (_req, _res, next) => next();

  // 1) Unconfigured AI service: bad itch_severity -> 400/1004 (9003); valid image -> 503/9999 (9002)
  const unconfiguredApp = express();
  unconfiguredApp.use('/api/v1/ai', createAiPredictRouter({ aiConfig: null, authenticate, authorize }));
  unconfiguredApp.use(errorHandler);
  const unconfiguredBase = await serve(t, unconfiguredApp);

  const badSevFd = new FormData();
  badSevFd.append('itch_severity', '5');
  badSevFd.append('image', new Blob([PNG], { type: 'image/png' }), 'lesion.png');
  const badSev = await fetch(`${unconfiguredBase}/api/v1/ai/predict/image`, {
    method: 'POST',
    body: badSevFd,
  });
  assert.deepEqual([badSev.status, (await badSev.json()).code], [400, pc('9003')]);

  const unconfFd = new FormData();
  unconfFd.append('itch_severity', '2');
  unconfFd.append('image', new Blob([PNG], { type: 'image/png' }), 'lesion.png');
  const unconfRes = await fetch(`${unconfiguredBase}/api/v1/ai/predict/image`, {
    method: 'POST',
    body: unconfFd,
  });
  assert.deepEqual([unconfRes.status, (await unconfRes.json()).code], [503, pc('9002')]);

  // 2) Configured AI service returning annotated image bytes & upstream failure -> 502/9999 (9001)
  const configuredApp = express();
  configuredApp.use('/api/v1/ai', createAiPredictRouter({
    authenticate,
    authorize,
    aiConfig: {
      predictUrl: 'https://ai.internal.example/predict',
      timeoutMs: 3000,
      fetchImpl: async () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } }),
    },
  }));
  configuredApp.use(errorHandler);
  const configuredBase = await serve(t, configuredApp);
  const okFd = new FormData();
  okFd.append('itch_severity', '2');
  okFd.append('image', new Blob([PNG], { type: 'image/png' }), 'lesion.png');
  const okRes = await fetch(`${configuredBase}/api/v1/ai/predict/image`, {
    method: 'POST',
    body: okFd,
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await okRes.arrayBuffer()), PNG);

  const failedUpstreamApp = express();
  failedUpstreamApp.use('/api/v1/ai', createAiPredictRouter({
    authenticate,
    authorize,
    aiConfig: {
      predictUrl: 'https://ai.internal.example/predict',
      timeoutMs: 1000,
      fetchImpl: async () => new Response('upstream boom', { status: 500 }),
    },
  }));
  failedUpstreamApp.use(errorHandler);
  const failBase = await serve(t, failedUpstreamApp);
  const failFd = new FormData();
  failFd.append('image', new Blob([PNG], { type: 'image/png' }), 'lesion.png');
  const failRes = await fetch(`${failBase}/api/v1/ai/predict/image`, { method: 'POST', body: failFd });
  assert.deepEqual([failRes.status, (await failRes.json()).code], [502, pc('9001')]);

  // S2-21: AI proxy sets redirect:'error', rejects image/svg+xml and non-JSON text/html, and validates magic bytes
  const { createAiPredictService } = require('../src/modules/integrations/ai-predict.service');
  let capturedInit = null;
  const svgSvc = createAiPredictService({
    predictUrl: 'https://ai.internal.example/predict',
    fetchImpl: async (_url, init) => {
      capturedInit = init;
      return new Response('<svg onload="alert(1)"/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } });
    },
  });
  await assert.rejects(() => svgSvc.predictImage({}, { buffer: PNG, mimetype: 'image/png' }), { status: 502, code: '9001' });
  assert.equal(capturedInit.redirect, 'error');

  const fakePngSvc = createAiPredictService({
    predictUrl: 'https://ai.internal.example/predict',
    fetchImpl: async () => new Response('not-a-real-png', { status: 200, headers: { 'content-type': 'image/png' } }),
  });
  await assert.rejects(() => fakePngSvc.predictImage({}, { buffer: PNG, mimetype: 'image/png' }), { status: 502, code: '9001' });

  const htmlSvc = createAiPredictService({
    predictUrl: 'https://ai.internal.example/predict',
    fetchImpl: async () => new Response('<html>oops</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
  });
  await assert.rejects(() => htmlSvc.predictImage({}, { buffer: PNG, mimetype: 'image/png' }), { status: 502, code: '9001' });
});

test('S1-12: POST /api/v1/ai/predict/image requires authorize (fail-closed) and rejects patients, nurses, admins and unauthorized staff before multipart parsing', async (t) => {
  const { createAiPredictRouter } = require('../src/modules/integrations/ai-predict.routes');
  const { DEFAULT_ACTION_PERMISSIONS, isActionAllowed } = require('../src/config/auth');

  // Fail-closed when authorize is omitted
  assert.throws(() => createAiPredictRouter({ aiConfig: null, authenticate: (_req, _res, next) => next() }), /authorize/);

  const profiles = {
    patient: { account_id: '30', person_id: '3', patient_id: '3', role_name: 'benh_nhan', permissions: ['manage_medical_records'] },
    nurse: { account_id: '40', person_id: '4', staff_id: '4', role_name: 'dieu_duong', permissions: ['manage_medical_records'] },
    admin: { account_id: '10', person_id: '1', staff_id: '1', role_name: 'admin', permissions: ['manage_medical_records', 'manage_users_v2'] },
    unprivDoctor: { account_id: '21', person_id: '21', staff_id: '21', role_name: 'bac_si', permissions: [] },
    doctor: { account_id: '20', person_id: '2', staff_id: '2', role_name: 'bac_si', permissions: ['manage_medical_records'] },
  };
  const authenticate = (req, _res, next) => { req.auth = profiles[req.get('x-who')]; next(); };
  const authorize = (action) => (req, _res, next) => {
    if (!isActionAllowed(req.auth?.permissions, DEFAULT_ACTION_PERMISSIONS[action])) {
      return next(Object.assign(new Error('Permission denied'), { status: 403, code: '3101', expose: true }));
    }
    return next();
  };

  const app = express();
  app.use('/api/v1/ai', createAiPredictRouter({ aiConfig: null, authenticate, authorize }));
  app.use(errorHandler);
  const base = await serve(t, app);

  // Sending non-multipart requests proves authorization fires BEFORE parsePredictMultipart (403, NOT 415)
  for (const who of ['patient', 'nurse', 'admin', 'unprivDoctor']) {
    const res = await fetch(`${base}/api/v1/ai/predict/image`, { method: 'POST', headers: { 'x-who': who } });
    const body = await res.json();
    assert.deepEqual([res.status, body.code], [403, pc('3101')], `Caller ${who} must be denied 403/1009`);
  }
  // Authorized doctor passes authz and hits multipart validation (415)
  const docRes = await fetch(`${base}/api/v1/ai/predict/image`, { method: 'POST', headers: { 'x-who': 'doctor' } });
  assert.equal(docRes.status, 415);
});
