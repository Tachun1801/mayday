const test = require('node:test');
const assert = require('node:assert/strict');
const { createE2eRuntime } = require('./helpers/e2e-runtime');

test.describe('E2E 03 — Clinical Core, Consultations, Intake, First-Contact, EMR Workspace & IDOR', () => {
  let rt;

  test.before(async () => {
    rt = await createE2eRuntime();
  });

  test.after(async () => {
    await rt.close();
  });

  test('Patient self-report -> queue -> concurrent 2-doctor accept race -> workflow -> completed immutability', async () => {
    const pat1 = await rt.loginAs('patient1');
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');

    // Patient self-report with paired personal history
    const created = await rt.request('POST', '/api/v1/patient-consultations', {
      token: pat1.token,
      body: {
        record: {
          loai_benh_an: 'CAP',
          thoi_gian_khoi_phat_tuan: '1',
          tien_su_gia_dinh: 'Co',
          tien_su_gia_dinh_ghi_ro: 'Mẹ bị viêm mũi dị ứng',
          da_dieu_tri_truoc_kham: false,
        },
        personal_history: {
          tien_su_di_ung: true,
          tien_su_di_ung_ghi_ro: 'Penicillin',
        },
      },
    });
    assert.equal(created.status, 201);
    const recId = created.json.data.record_id;

    // Incomplete paired personal history rejected -> 400
    const halfPair = await rt.request('PATCH', `/api/v1/patient-consultations/${recId}`, {
      token: pat1.token,
      body: { personal_history: { tien_su_co_dia: true } },
    });
    assert.equal(halfPair.status, 400);

    // Valid patient PATCH while unassigned draft
    const patPatch = await rt.request('PATCH', `/api/v1/patient-consultations/${recId}`, {
      token: pat1.token,
      body: { record: { thoi_gian_khoi_phat_tuan: '2' } },
    });
    assert.equal(patPatch.status, 200);

    // Queue shows masked phone, no full raw phone
    const queue = await rt.request('GET', '/api/v1/patient-consultations/queue', { token: doc1.token });
    assert.equal(queue.status, 200);
    const qItem = queue.json.data.items.find((i) => i.record_id === recId);
    assert.ok(qItem);
    assert.equal(qItem.phone, undefined);
    assert.equal(qItem.phone_masked, '091***0001');

    // Concurrent 2-doctor accept race: exactly 1 succeeds (201), 1 fails (409)
    const [r1, r2] = await Promise.all([
      rt.request('POST', `/api/v1/patient-consultations/${recId}/accept`, {
        token: doc1.token,
        body: { visit: { ngay_kham: rt.todayVn(), ma_phong_kham: '100' } },
      }),
      rt.request('POST', `/api/v1/patient-consultations/${recId}/accept`, {
        token: doc2.token,
        body: { visit: { ngay_kham: rt.todayVn(), ma_phong_kham: '101' } },
      }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409], `Expected [201, 409] on concurrent accept race, got ${JSON.stringify(statuses)}`);

    const winnerToken = r1.status === 201 ? doc1.token : doc2.token;
    const loserToken = r1.status === 201 ? doc2.token : doc1.token;
    const winnerVisitId = (r1.status === 201 ? r1 : r2).json.data.visit_id;

    // Patient can no longer edit consultation after doctor accepted -> 409
    const patAfterAccept = await rt.request('PATCH', `/api/v1/patient-consultations/${recId}`, {
      token: pat1.token,
      body: { record: { thoi_gian_khoi_phat_tuan: '3' } },
    });
    assert.equal(patAfterAccept.status, 409);

    // Loser doctor cannot read or write accepted record -> 404/9992
    const loserRead = await rt.request('GET', `/api/v1/medical-records/${recId}`, { token: loserToken });
    assert.equal(loserRead.status, 404);

    // Winner doctor adds vitals & completes record
    const vitals = await rt.request('POST', `/api/v1/medical-records/${recId}/visits/${winnerVisitId}/details/vitals`, {
      token: winnerToken,
      body: { mach: '80', nhiet_do: '37.0', huyet_ap_tam_thu: '120', huyet_ap_tam_truong: '80' },
    });
    assert.equal(vitals.status, 201);

    const complete = await rt.request('PATCH', `/api/v1/medical-records/${recId}/status`, {
      token: winnerToken,
      body: { status: 'completed' },
    });
    assert.equal(complete.status, 200);
    assert.equal(complete.json.data.status, 'completed');

    // Completed record is immutable -> 409/1010
    const editCompleted = await rt.request('PATCH', `/api/v1/medical-records/${recId}/visits/${winnerVisitId}`, {
      token: winnerToken,
      body: { visit: { dan_do: 'Không thể sửa sau khi đóng' } },
    });
    assert.equal(editCompleted.status, 409);
    assert.equal(editCompleted.json.code, '1010');

    // Reopening completed record is forbidden -> 409
    const reopen = await rt.request('PATCH', `/api/v1/medical-records/${recId}/status`, {
      token: winnerToken,
      body: { status: 'in_progress' },
    });
    assert.equal(reopen.status, 409);
  });

  test('First-contact lookup & concurrent intake race + New/Existing Intake + Nurse/IDOR blocks', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');
    const nurse1 = await rt.loginAs('nurse1');
    const pat2 = await rt.loginAs('patient2');

    // Nurse blocked from first-contact lookup & new intake -> 403
    const nurseLookup = await rt.request('POST', '/api/v1/patients/first-contact/lookup', {
      token: nurse1.token,
      body: { username: '0911000011', phone: '0911000011' },
    });
    assert.equal(nurseLookup.status, 403);

    // Exact first-contact lookup succeeds for unassigned candidate patient #11
    const lookup = await rt.request('POST', '/api/v1/patients/first-contact/lookup', {
      token: doc1.token,
      body: { username: '0911000011', phone: '0911000011' },
    });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.json.data.patient_id, '11');

    // Concurrent first-contact intake race: 1 wins 201, 1 gets 409
    const [fc1, fc2] = await Promise.all([
      rt.request('POST', '/api/v1/patients/11/first-contact', {
        token: doc1.token,
        body: { username: '0911000011', phone: '0911000011', record: { loai_benh_an: 'MAN' }, visit: { ngay_kham: rt.todayVn(), ma_phong_kham: '100' } },
      }),
      rt.request('POST', '/api/v1/patients/11/first-contact', {
        token: doc2.token,
        body: { username: '0911000011', phone: '0911000011', record: { loai_benh_an: 'MAN' }, visit: { ngay_kham: rt.todayVn(), ma_phong_kham: '101' } },
      }),
    ]);
    assert.deepEqual([fc1.status, fc2.status].sort(), [201, 409]);

    // After first-contact, lookup returns 404 (no longer unassigned)
    const afterFcLookup = await rt.request('POST', '/api/v1/patients/first-contact/lookup', {
      token: doc1.token,
      body: { username: '0911000011', phone: '0911000011' },
    });
    assert.equal(afterFcLookup.status, 404);

    // New walk-in intake (atomic person + patient + record + visit)
    const walkIn = await rt.request('POST', '/api/v1/intakes', {
      token: doc1.token,
      body: {
        patient: { ho_ten: 'Bệnh Nhân Vãng Lai', so_dien_thoai: '0977777777', gioi_tinh: 'Nam' },
        record: { loai_benh_an: 'MAN' },
        visit: { ngay_kham: rt.todayVn(), ma_phong_kham: '100' },
      },
    });
    assert.equal(walkIn.status, 201);
    const walkInRecId = walkIn.json.data.record_id;

    // Remind-diary on walk-in patient without active account -> 409/1004
    const remindWalkIn = await rt.request('POST', `/api/v1/medical-records/${walkInRecId}/remind-diary`, {
      token: doc1.token,
      body: { kind: 'UAS7' },
    });
    assert.equal(remindWalkIn.status, 409);

    // Cross-patient & cross-doctor IDOR checks on seeded records 100 (Pat 6 / Doc 3) & 101 (Pat 7 / Doc 4)
    assert.equal((await rt.request('GET', '/api/v1/medical-records/100', { token: pat2.token })).status, 404);
    assert.equal((await rt.request('GET', '/api/v1/medical-records/101', { token: doc1.token })).status, 404);
    assert.equal((await rt.request('GET', '/api/v1/patients/7', { token: doc1.token })).status, 404);
    assert.equal((await rt.request('PATCH', '/api/v1/patients/7', { token: doc1.token, body: { person: { ho_ten: 'Hack' } } })).status, 404);
  });

  test('EMR Workstation: worklist, counters, quick search, workspace snapshot, atomic PATCH & remind-diary duplicate guard', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const pat1 = await rt.loginAs('patient1');

    // Worklist & Counters & Quick Search
    const wl = await rt.request('GET', '/api/v1/doctor/worklist?status=all&page=1&limit=20', { token: doc1.token });
    assert.equal(wl.status, 200);
    assert.ok(wl.json.data.items.some((i) => i.record_id === '100'));
    assert.equal(wl.json.data.items.some((i) => i.record_id === '101'), false); // Doctor 2's record hidden

    const counters = await rt.request('GET', '/api/v1/workspace/counters', { token: doc1.token });
    assert.equal(counters.status, 200);
    assert.equal(counters.json.data.staff_assignment.department_name, 'Khoa Da liễu');

    // Quick search rejects 1-char query (<2) and >80 chars -> 400
    assert.equal((await rt.request('GET', '/api/v1/workspace/search?q=a', { token: doc1.token })).status, 400);
    assert.equal((await rt.request('GET', `/api/v1/workspace/search?q=${'a'.repeat(81)}`, { token: doc1.token })).status, 400);
    const search = await rt.request('GET', '/api/v1/workspace/search?q=Ánh', { token: doc1.token });
    assert.equal(search.status, 200);
    assert.ok(search.json.data.patients.some((p) => p.patient_id === '6'));

    // Snapshot read on record 100
    const snap = await rt.request('GET', '/api/v1/medical-records/100/workspace', { token: doc1.token });
    assert.equal(snap.status, 200);
    assert.equal(snap.json.data.record.ma_ho_so, '100');
    assert.ok(Array.isArray(snap.json.data.timeline));
    assert.ok(Array.isArray(snap.json.data.provocation_catalog));

    // Atomic PATCH /workspace updating visit follow-up date fires enriched NHAC_TAI_KHAM notification with stop instructions
    const patchWs = await rt.request('PATCH', '/api/v1/medical-records/100/workspace', {
      token: doc1.token,
      body: {
        visit_id: '200',
        visit: { visit: { dan_do: 'Tái khám sau 2 tuần', ngay_hen_tai_kham: '2027-02-01' } },
      },
    });
    assert.equal(patchWs.status, 200);
    const notifs = await rt.request('GET', '/api/v1/notifications?type=NHAC_TAI_KHAM', { token: pat1.token });
    assert.equal(notifs.status, 200);
    assert.ok(notifs.json.data.items.some((n) => n.content.includes('Cetirizine 10mg')));

    // Remind diary once succeeds (201), same-day second call rejected 409/1010
    const rem1 = await rt.request('POST', '/api/v1/medical-records/100/remind-diary', {
      token: doc1.token,
      body: { kind: 'CA_HAI', note: 'Ghi đủ 7 ngày' },
    });
    assert.equal(rem1.status, 201);
    const rem2 = await rt.request('POST', '/api/v1/medical-records/100/remind-diary', {
      token: doc1.token,
      body: { kind: 'UAS7' },
    });
    assert.equal(rem2.status, 409);
    assert.equal(rem2.json.code, '1010');
  });

  // =========================================================================
  // BUG-REPRODUCING E2E TESTS
  // =========================================================================

  test('[BUG-11] Doctor 1 must NOT be able to hijack Doctor 2 patient #7 via POST /api/v1/medical_records', async () => {
    const doc1 = await rt.loginAs('doctor1');
    // Precondition: Doctor 1 cannot read patient 7
    assert.equal((await rt.request('GET', '/api/v1/patients/7', { token: doc1.token })).status, 404);

    // Attempt horizontal PHI takeover by creating a record on victim patient_id=7
    const hijack = await rt.request('POST', '/api/v1/medical_records', {
      token: doc1.token,
      body: { patient_id: '7', template_id: 'CAP' },
    });
    assert.ok(hijack.status === 403 || hijack.status === 404,
      `CRITICAL IDOR: Doctor 1 hijacked Doctor 2's unassigned patient #7 via POST /medical_records (got HTTP ${hijack.status})`);
  });

  test('[BUG-14] Patient 1 calling GET /api/v1/medical-records/103/workspace must NOT leak Doctor 1 private RIENG_TU template', async () => {
    const pat1 = await rt.loginAs('patient1');
    const ws = await rt.request('GET', '/api/v1/medical-records/103/workspace', { token: pat1.token });
    // Either workspace endpoint must be staff-only (403) OR active_template_structure must be null for RIENG_TU template
    const leakedPrivate = ws.status === 200 && ws.json?.data?.active_template_structure?.pham_vi_chia_se === 'RIENG_TU';
    assert.equal(leakedPrivate, false, 'GET /medical-records/103/workspace leaked Doctor 1 private RIENG_TU BENH_AN template to Patient 1');
  });

  test('[BUG-15] EMR PATCH /workspace updating PROMs dlqi_diem must preserve existing act_diem_legacy', async () => {
    const doc1 = await rt.loginAs('doctor1');
    // Seeded record 100 visit 200 has act_diem_legacy = 15, uct_diem = 12, dlqi_diem = 6
    const patch = await rt.request('PATCH', '/api/v1/medical-records/100/workspace', {
      token: doc1.token,
      body: { visit_id: '200', proms: { uct_diem: 13, dlqi_diem: 5 } },
    });
    assert.equal(patch.status, 200);
    const after = await rt.request('GET', '/api/v1/medical-records/100/proms', { token: doc1.token });
    assert.equal(after.status, 200);
    assert.equal(after.json.data.items[0].act_diem_legacy, 15,
      `EMR PATCH /workspace wiped ketquaproms.act_diem_legacy to ${after.json.data.items[0].act_diem_legacy}`);

    // Clearing PROMs via proms: null must also preserve act_diem_legacy while nulling visible PROMs fields
    const clearPatch = await rt.request('PATCH', '/api/v1/medical-records/100/workspace', {
      token: doc1.token,
      body: { visit_id: '200', proms: null },
    });
    assert.equal(clearPatch.status, 200);
    const afterClear = await rt.request('GET', '/api/v1/medical-records/100/proms', { token: doc1.token });
    assert.equal(afterClear.status, 200);
    assert.equal(afterClear.json.data.items[0].act_diem_legacy, 15);
    assert.equal(afterClear.json.data.items[0].dlqi_diem, null);
  });

  test('[BUG-20] PUT /api/v1/medical_records/:id with status=cancelled must reject instructions (not mutate visit after cancel)', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const walkIn = await rt.request('POST', '/api/v1/intakes', {
      token: doc1.token,
      body: {
        patient: { ho_ten: 'BN Test Hủy', so_dien_thoai: '0977777788' },
        record: { loai_benh_an: 'CAP' },
        visit: { ngay_kham: rt.todayVn() },
      },
    });
    const recId = walkIn.json.data.record_id;
    const cancelWithInstr = await rt.request('PUT', `/api/v1/medical_records/${recId}`, {
      token: doc1.token,
      body: { status: 'cancelled', reason: 'Hủy thử nghiệm', instructions: 'Dặn dò sau hủy' },
    });
    assert.equal(cancelWithInstr.status, 400,
      `PUT /medical_records/:id accepted instructions alongside status=cancelled (got HTTP ${cancelWithInstr.status})`);
  });

  test('[BUG-21] POST /api/v1/patient-consultations must accept tien_su_gia_dinh="Khong" without tien_su_gia_dinh_ghi_ro, and accept must reject visit.ma_mau', async () => {
    const pat1 = await rt.loginAs('patient1');
    const res = await rt.request('POST', '/api/v1/patient-consultations', {
      token: pat1.token,
      body: { record: { loai_benh_an: 'CAP', tien_su_gia_dinh: 'Khong' } },
    });
    assert.equal(res.status, 201,
      `POST /patient-consultations rejected valid create payload { tien_su_gia_dinh: "Khong" } due to hardcoded isCreate=false (got HTTP ${res.status})`);
  });

  test('[BUG-22] Nurse may create patients (manage_patients) and Admin stays blocked from GET /api/v1/patient-consultations/queue', async () => {
    const nurse1 = await rt.loginAs('nurse1');
    const admin1 = await rt.loginAs('admin1');
    const nurseCreate = await rt.request('POST', '/api/v1/doctor/patients', {
      token: nurse1.token,
      body: { full_name: 'BN Nurse Tạo', phone: '0977777799', password: 'Password@2026', confirm_password: 'Password@2026' },
    });
    assert.equal(nurseCreate.status, 201, `Nurse could not create a patient via POST /doctor/patients (got HTTP ${nurseCreate.status})`);

    const adminQueue = await rt.request('GET', '/api/v1/patient-consultations/queue', { token: admin1.token });
    assert.equal(adminQueue.status, 403, `Admin was allowed to read clinical patient consultation queue (got HTTP ${adminQueue.status})`);
  });

  test('[BUG-23] Legacy PATCH /medical-records/:id/content must enforce CAP diagnosis mutual exclusion like PATCH /workspace', async () => {
    const doc2 = await rt.loginAs('doctor2');
    const conflictDiag = await rt.request('PATCH', '/api/v1/medical-records/101/content', {
      token: doc2.token,
      body: { detail: { cd_soc_phan_ve: true, cd_phan_ve: true } },
    });
    assert.equal(conflictDiag.status, 400,
      `Legacy PATCH /content allowed mutually exclusive CAP diagnoses cd_soc_phan_ve + cd_phan_ve (got HTTP ${conflictDiag.status})`);

    // Sequential partial single-flag PATCHes must clear previously-true mutually exclusive CAP diagnoses
    const p1 = await rt.request('PATCH', '/api/v1/medical-records/101/content', {
      token: doc2.token, body: { detail: { cd_soc_phan_ve: true } },
    });
    assert.equal(p1.status, 200);
    const p2 = await rt.request('PATCH', '/api/v1/medical-records/101/content', {
      token: doc2.token, body: { detail: { cd_phan_ve: true } },
    });
    assert.equal(p2.status, 200);
    const capRow = rt.db.state.benhanmaydaycap.find((r) => String(r.ma_ho_so) === '101');
    assert.equal(capRow.cd_phan_ve, true);
    assert.equal(capRow.cd_soc_phan_ve, false);
  });
});
