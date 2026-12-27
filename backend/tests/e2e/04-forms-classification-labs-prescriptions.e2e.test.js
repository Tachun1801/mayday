const test = require('node:test');
const assert = require('node:assert/strict');
const { createE2eRuntime } = require('./helpers/e2e-runtime');

test.describe('E2E 04 — Dynamic Forms, Classification, Custom TUY_CHINH Records, Prescriptions & Labs', () => {
  let rt;

  test.before(async () => {
    rt = await createE2eRuntime();
  });

  test.after(async () => {
    await rt.close();
  });

  test('Dynamic Form Builder (Slide 11): create BENH_AN -> sections/questions/cycle guard -> publish -> visibility -> copy -> retire', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');

    // List template types
    const types = await rt.request('GET', '/api/v1/templates/types', { token: doc1.token });
    assert.equal(types.status, 200);
    assert.equal(types.json.data.items.length, 3);

    // Doctor 1 creates private BENH_AN draft
    const created = await rt.request('POST', '/api/v1/templates', {
      token: doc1.token,
      body: { code: 'BA_E2E_DOC1', name: 'Bệnh án E2E BS1', type: 'BENH_AN', visibility: 'RIENG_TU' },
    });
    assert.equal(created.status, 201);
    const tplId = created.json.data.id;

    // Doctor 2 cannot see or edit Doctor 1's private draft -> 403/1009
    assert.equal((await rt.request('GET', `/api/v1/templates/${tplId}`, { token: doc2.token })).status, 403);
    assert.equal((await rt.request('PUT', `/api/v1/templates/${tplId}`, { token: doc2.token, body: { name: 'Hack' } })).status, 403);

    // Add section + questions + parent/child condition + cycle rejection
    const sec = await rt.request('POST', `/api/v1/templates/${tplId}/sections`, {
      token: doc1.token,
      body: { title: 'Triệu chứng chính', order: 1 },
    });
    assert.equal(sec.status, 201);
    const secId = sec.json.data.id;

    const q1 = await rt.request('POST', `/api/v1/templates/sections/${secId}/questions`, {
      token: doc1.token,
      body: {
        code: 'Q_ROOT', content: 'Có phù mạch?', type: 'CHON_MOT', required: true, order: 1,
        options: [{ code: 'CO', content: 'Có', order: 1 }, { code: 'KHONG', content: 'Không', order: 2 }],
      },
    });
    assert.equal(q1.status, 201);
    const q1Id = q1.json.data.id;

    const q2 = await rt.request('POST', `/api/v1/templates/sections/${secId}/questions`, {
      token: doc1.token,
      body: {
        code: 'Q_CHILD', content: 'Vị trí phù mạch', type: 'CHU', required: false, order: 2,
        parent_question_id: q1Id, display_condition: { op: 'eq', value: 'CO' },
      },
    });
    assert.equal(q2.status, 201);
    const q2Id = q2.json.data.id;

    // Circular parent reference (q1 -> q2 -> q1) rejected -> 400
    const cycle = await rt.request('PUT', `/api/v1/templates/questions/${q1Id}`, {
      token: doc1.token,
      body: { parent_question_id: q2Id },
    });
    assert.equal(cycle.status, 400);

    // Publish template -> locks structure mutations (409/1010)
    const pub = await rt.request('POST', `/api/v1/templates/${tplId}/publish`, { token: doc1.token });
    assert.equal(pub.status, 200);
    const editPub = await rt.request('PUT', `/api/v1/templates/${tplId}`, { token: doc1.token, body: { name: 'Locked' } });
    assert.equal(editPub.status, 409);
    assert.equal(editPub.json.code, '1010');

    // Toggle visibility to CONG_KHAI -> Doctor 2 can view and copy it into a new NHAP/RIENG_TU template
    const makePublic = await rt.request('PATCH', `/api/v1/templates/${tplId}/visibility`, {
      token: doc1.token,
      body: { visibility: 'CONG_KHAI' },
    });
    assert.equal(makePublic.status, 200);

    const doc2View = await rt.request('GET', `/api/v1/templates/${tplId}`, { token: doc2.token });
    assert.equal(doc2View.status, 200);

    const copied = await rt.request('POST', `/api/v1/templates/${tplId}/copy`, {
      token: doc2.token,
      body: { code: 'BA_E2E_DOC2_COPY' },
    });
    assert.equal(copied.status, 201);
    assert.equal(copied.json.data.trang_thai, 'NHAP');
    assert.equal(copied.json.data.pham_vi_chia_se, 'RIENG_TU');

    // Doctor 2 cannot retire Doctor 1's template -> 403; Doctor 1 retires it -> 200
    assert.equal((await rt.request('POST', `/api/v1/templates/${tplId}/retire`, { token: doc2.token })).status, 403);
    assert.equal((await rt.request('POST', `/api/v1/templates/${tplId}/retire`, { token: doc1.token })).status, 200);
  });

  test('Classification (medrec01/02) + Custom TUY_CHINH Record (medrec03/08/10) + Answers Save/Submit', async () => {
    const pat1 = await rt.loginAs('patient1');
    const pat2 = await rt.loginAs('patient2');
    const doc1 = await rt.loginAs('doctor1');

    // medrec01: read classification questions
    const clsQ = await rt.request('GET', '/api/v1/medical_records/classify-questions', { token: pat1.token });
    assert.equal(clsQ.status, 200);
    assert.equal(clsQ.json.data.ma_mau, '1');

    // medrec02: classify >6 weeks -> suggests MAN, confirm on record 100
    const clsRes = await rt.request('POST', '/api/v1/medical_records/classify', {
      token: pat1.token,
      body: { answers: { DURATION_WEEKS: 10 } },
    });
    assert.equal(clsRes.status, 200);
    assert.equal(clsRes.json.data.suggested_type, 'MAN');
    const clsFormId = clsRes.json.data.classification_form_id;

    const confirmed = await rt.request('POST', '/api/v1/medical_records/100/confirm-classification', {
      token: doc1.token,
      body: { classification_form_id: clsFormId },
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.json.data.comparison.khop, true);

    const history = await rt.request('GET', '/api/v1/medical_records/100/classifications', { token: doc1.token });
    assert.equal(history.status, 200);
    assert.ok(history.json.data.items.some((c) => c.ma_phieu === clsFormId));

    // medrec03: create TUY_CHINH record with published public BENH_AN template #3 + initial answers
    const customRec = await rt.request('POST', '/api/v1/medical_records', {
      token: doc1.token,
      body: {
        patient_id: '6',
        template_id: '3',
        room_id: '100',
        answers: { CHIEF_NOTE: 'Nổi sẩn phù toàn thân', SEVERITY_NUM: 7 },
      },
    });
    assert.equal(customRec.status, 201);
    const customRecId = customRec.json.data.medical_record_id;
    assert.equal(customRec.json.data.record_type, 'TUY_CHINH');
    assert.equal(customRec.json.data.template_id, '3');

    // medrec08: Patient 2 cannot read Patient 1's answers -> 403/1009; Patient 1 can
    assert.equal((await rt.request('GET', `/api/v1/medical_records/${customRecId}/answers`, { token: pat2.token })).status, 403);
    const ans = await rt.request('GET', `/api/v1/medical_records/${customRecId}/answers`, { token: pat1.token });
    assert.equal(ans.status, 200);
    assert.equal(ans.json.data.forms[0].answers.CHIEF_NOTE, 'Nổi sẩn phù toàn thân');
    const formId = ans.json.data.forms[0].form_id;

    // medrec10: numeric bound > 10 fails 400; valid update succeeds; submit locks form (double submit -> 409)
    const badNum = await rt.request('PUT', `/api/v1/medical_records/${customRecId}/answers`, {
      token: doc1.token,
      body: { form_id: formId, answers: { SEVERITY_NUM: 99 } },
    });
    assert.equal(badNum.status, 400);

    const okUpdate = await rt.request('PUT', `/api/v1/medical_records/${customRecId}/answers`, {
      token: doc1.token,
      body: { form_id: formId, answers: { SEVERITY_NUM: 8 } },
    });
    assert.equal(okUpdate.status, 200);
    assert.equal(okUpdate.json.data.saved_count, 1);

    const sub1 = await rt.request('POST', `/api/v1/medical_records/${customRecId}/forms/${formId}/submit`, { token: doc1.token });
    assert.equal(sub1.status, 200);
    const sub2 = await rt.request('POST', `/api/v1/medical_records/${customRecId}/forms/${formId}/submit`, { token: doc1.token });
    assert.equal(sub2.status, 409);

    // PHAN_LOAI rejected on /answers -> 400/1004
    const phanLoaiAns = await rt.request('PUT', '/api/v1/medical_records/100/answers', {
      token: doc1.token,
      body: { template_id: '1', answers: { DURATION_WEEKS: 5 } },
    });
    assert.equal(phanLoaiAns.status, 400);
  });

  test('Prescriptions (Legacy + EAACI step + Stop instructions + Cancel + Slide 7) & Lab Requests/Results + Auto-Fulfill', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const doc2 = await rt.loginAs('doctor2');
    const pat1 = await rt.loginAs('patient1');

    // Legacy prescription with catalog drug + EAACI step + stop instruction (Khac requires detail)
    const badStop = await rt.request('POST', '/api/v1/medical-records/100/visits/200/prescriptions', {
      token: doc1.token,
      body: {
        ngay_ke_don: rt.todayVn(),
        items: [{ ma_thuoc: 'DES5', lieu_dung: '1 viên/ngày', thoi_gian_dung: '10 ngày' }],
        stop_instructions: [{ thuoc_can_ngung: 'DES5', muc_dich: 'Khac' }], // missing muc_dich_khac_ghi_ro
      },
    });
    assert.equal(badStop.status, 400);

    const okRx = await rt.request('POST', '/api/v1/medical-records/100/visits/200/prescriptions', {
      token: doc1.token,
      body: {
        ngay_ke_don: rt.todayVn(),
        ghi_chu_dieu_tri: 'Bậc 2 EAACI',
        items: [{ ma_thuoc: 'DES5', lieu_dung: '2 viên/ngày', thoi_gian_dung: '14 ngày', ma_ke_hoach_dieu_tri: 'BUOC_2_SGAH1_TANG_LIEU' }],
        stop_instructions: [{ thuoc_can_ngung: 'Desloratadine', thoi_gian_ngung_ngay: 5, muc_dich: 'Khac', muc_dich_khac_ghi_ro: 'Chuẩn bị test da' }],
      },
    });
    assert.equal(okRx.status, 201);
    const rxId = okRx.json.data.prescription_id;

    // Cancel prescription (DANG_DIEU_TRI -> HUY); double cancel -> 409
    const cancelRx = await rt.request('PATCH', `/api/v1/medical-records/100/visits/200/prescriptions/${rxId}/cancel`, {
      token: doc1.token,
      body: {},
    });
    assert.equal(cancelRx.status, 200);
    assert.equal(cancelRx.json.data.status, 'HUY');
    const cancelAgain = await rt.request('PATCH', `/api/v1/medical-records/100/visits/200/prescriptions/${rxId}/cancel`, {
      token: doc1.token,
      body: {},
    });
    assert.equal(cancelAgain.status, 409);

    // Slide 7 POST /prescriptions: refuses frequency/instruction -> 400; empty items -> 400/1002; unassigned doc2 -> 403; completed record -> 409
    assert.equal((await rt.request('POST', '/api/v1/prescriptions', { token: doc1.token, body: { medical_record_id: '100', items: [] } })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/prescriptions', { token: doc1.token, body: { medical_record_id: '100', items: [{ medicine_name: 'A', dosage: '1', duration: '5d', frequency: '2x' }] } })).status, 400);
    assert.equal((await rt.request('POST', '/api/v1/prescriptions', { token: doc2.token, body: { medical_record_id: '100', items: [{ medicine_name: 'A', dosage: '1', duration: '5d' }] } })).status, 403);
    assert.equal((await rt.request('POST', '/api/v1/prescriptions', { token: doc1.token, body: { medical_record_id: '102', items: [{ medicine_name: 'A', dosage: '1', duration: '5d' }] } })).status, 409);

    const sheetRx = await rt.request('POST', '/api/v1/prescriptions', {
      token: doc1.token,
      body: { medical_record_id: '100', note: 'Kê theo Sheet', items: [{ medicine_name: 'Bilastine 20mg', dosage: '1 viên', duration: '7 ngày' }] },
    });
    assert.equal(sheetRx.status, 201);
    assert.equal(sheetRx.json.data.items[0].medicine_name, 'Bilastine 20mg');

    // Lab catalog & requests (lab01/02) + auto_fulfill_orders via PATCH /workspace
    const catMan = await rt.request('GET', '/api/v1/lab-requests/catalog?scope=MAN', { token: doc1.token });
    assert.equal(catMan.status, 200);
    assert.ok(catMan.json.data.items.some((c) => c.code === 'IGE'));

    const labReq = await rt.request('POST', '/api/v1/lab-requests', {
      token: doc1.token,
      body: { medical_record_id: '100', visit_id: '200', items: ['CBC', 'IGE', 'ANTI_TPO'], priority: 'KHAN', reason: 'Đánh giá CSU' },
    });
    assert.equal(labReq.status, 201);
    const labReqId = labReq.json.data.lab_request_id;

    // Cancel one lab item (ANTI_TPO) -> remaining CBC, IGE
    const cancelItem = await rt.request('PATCH', `/api/v1/lab-requests/${labReqId}/items/ANTI_TPO/cancel`, { token: doc1.token });
    assert.equal(cancelItem.status, 200);

    // Save lab results via PATCH /workspace with auto_fulfill_orders: true -> auto-completes CBC & IGE!
    const fulfill = await rt.request('PATCH', '/api/v1/medical-records/100/workspace', {
      token: doc1.token,
      body: {
        visit_id: '200',
        lab_result: {
          result: { wbc: '7.2500', ige_toan_phan: '180.5000' },
          detail: { anti_tpo: '12.3400' },
          auto_fulfill_orders: true,
        },
      },
    });
    assert.equal(fulfill.status, 200);
    assert.equal(fulfill.json.data.fulfilled_lab_items, 2);

    // Patient 1 reads lab results (lab02); unassigned Doc 2 blocked 403
    assert.equal((await rt.request('GET', '/api/v1/lab-results/100', { token: doc2.token })).status, 403);
    const labRes = await rt.request('GET', '/api/v1/lab-results/100', { token: pat1.token });
    assert.equal(labRes.status, 200);
    const reqAfter = labRes.json.data.requests.find((r) => r.lab_request_id === labReqId);
    assert.equal(reqAfter.status, 'HOAN_THANH');
  });

  // =========================================================================
  // BUG-REPRODUCING E2E TESTS
  // =========================================================================

  test('[BUG-12] Unassigned Doctor 2 / Nurse must NOT inject unconfirmed classification onto Doctor 1 patient #6', async () => {
    const doc2 = await rt.loginAs('doctor2');
    const forged = await rt.request('POST', '/api/v1/medical_records/classify', {
      token: doc2.token,
      body: { patient_id: '6', answers: { DURATION_WEEKS: 1 } },
    });
    assert.ok(forged.status === 403 || forged.status === 404,
      `CRITICAL IDOR: Unassigned Doctor 2 injected forged classification onto Patient 6 (got HTTP ${forged.status})`);
  });

  test('[BUG-16] PATCH /api/v1/templates/:id/visibility on a RETIRED (NGUNG_DUNG) template must be rejected 409', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const c = await rt.request('POST', '/api/v1/templates', {
      token: doc1.token,
      body: { code: 'BA_RETIRE_VIS', name: 'Retired Visibility Test', type: 'BENH_AN', visibility: 'RIENG_TU' },
    });
    const tid = c.json.data.id;
    const sec = await rt.request('POST', `/api/v1/templates/${tid}/sections`, { token: doc1.token, body: { title: 'S1', order: 1 } });
    await rt.request('POST', `/api/v1/templates/sections/${sec.json.data.id}/questions`, { token: doc1.token, body: { code: 'Q1', content: 'Q', type: 'CHU', order: 1 } });
    await rt.request('POST', `/api/v1/templates/${tid}/publish`, { token: doc1.token });
    await rt.request('POST', `/api/v1/templates/${tid}/retire`, { token: doc1.token });

    const visRetired = await rt.request('PATCH', `/api/v1/templates/${tid}/visibility`, {
      token: doc1.token,
      body: { visibility: 'CONG_KHAI' },
    });
    assert.equal(visRetired.status, 409,
      `Retired (NGUNG_DUNG) template allowed visibility mutation to CONG_KHAI (got HTTP ${visRetired.status})`);
  });

  test('[BUG-17] POST /api/v1/medical_records/classify with CO_KHONG boolean OVER_6_WEEKS=true must suggest MAN (not ignore booleans)', async () => {
    const pat1 = await rt.loginAs('patient1');
    const res = await rt.request('POST', '/api/v1/medical_records/classify', {
      token: pat1.token,
      body: { answers: { OVER_6_WEEKS: true } },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.suggested_type, 'MAN',
      `evaluateSuggestedRecordType ignored boolean OVER_6_WEEKS=true and returned "${res.json.data.suggested_type}"`);
  });

  test('[BUG-18] TUY_CHINH lab request dead-end: POST /lab-requests on TUY_CHINH should be rejected when labs cannot be recorded for TUY_CHINH', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const orderOnCustom = await rt.request('POST', '/api/v1/lab-requests', {
      token: doc1.token,
      body: { medical_record_id: '103', visit_id: '203', items: ['CBC'] },
    });
    assert.ok(orderOnCustom.status === 400 || orderOnCustom.status === 409,
      `POST /lab-requests allowed ordering lab on TUY_CHINH record #103 even though ketquacanlamsang cannot store TUY_CHINH results (got HTTP ${orderOnCustom.status})`);
  });

  test('[BUG-18b] POST /api/v1/lab-requests/:id/link-result on already HOAN_THANH request must return 409 Conflict (not 400)', async () => {
    const doc1 = await rt.loginAs('doctor1');
    const req = await rt.request('POST', '/api/v1/lab-requests', {
      token: doc1.token,
      body: { medical_record_id: '100', visit_id: '200', items: ['CBC'] },
    });
    const reqId = req.json.data.lab_request_id;
    const lab = await rt.request('POST', '/api/v1/medical-records/100/visits/200/labs', {
      token: doc1.token,
      body: { result: { wbc: '6.5000' }, detail: {} },
    });
    const resId = lab.json.data.result_id;
    assert.equal((await rt.request('POST', `/api/v1/lab-requests/${reqId}/link-result`, { token: doc1.token, body: { result_id: resId } })).status, 200);
    const linkAgain = await rt.request('POST', `/api/v1/lab-requests/${reqId}/link-result`, {
      token: doc1.token,
      body: { result_id: resId },
    });
    assert.equal(linkAgain.status, 409,
      `Linking result to already HOAN_THANH lab request returned HTTP ${linkAgain.status} instead of 409`);
  });
});
