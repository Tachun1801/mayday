const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetRecordRouters } = require('../src/modules/clinical/sheet-records.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

function buildHarness({
  templateRow = {
    id: '12',
    code: 'BA_MEDAY_BS1',
    version: 1,
    type: 'BENH_AN',
    name: 'Mau benh an BS1',
    status: 'DANG_DUNG',
    visibility: 'RIENG_TU',
    created_by: '2',
  },
  lockRow = {
    id: '55',
    patient_id: '3',
    kind: 'TUY_CHINH',
    initial_template_id: '12',
    status: 'draft',
    has_visit: false,
  },
  recordDetail = {
    medical_record_id: '55',
    patient_id: '3',
    assigned_doctor_id: '2',
    status: 'in_progress',
    record_type: 'TUY_CHINH',
    template_id: '12',
    template_name: 'Mau benh an BS1',
    patient_name: 'Nguyen Van B',
    instructions: null,
    created_at: '2026-12-16T08:00:00Z',
  },
  fail42501 = false,
  missingMandatoryOnSubmit = false,
} = {}) {
  const calls = [];
  let inTx = false;
  let activeActor = null;

  const run = async (sql, values = []) => {
    calls.push({ sql, values, inTx, activeActor });

    if (sql === 'BEGIN') {
      inTx = true;
      return { rows: [] };
    }
    if (sql === 'COMMIT' || sql === 'ROLLBACK') {
      inTx = false;
      activeActor = null;
      return { rows: [] };
    }
    if (sql.includes("set_config('mayday.ma_nguoi'")) {
      activeActor = values[0];
      return { rows: [{ set_config: values[0] }] };
    }
    if (fail42501 && (sql.includes('INSERT INTO public.hosobenhan') || sql.includes('INSERT INTO public.phienkham'))) {
      throw Object.assign(new Error('Mẫu bệnh án không khả dụng'), { code: '42501' });
    }

    // Classification functions & view
    if (sql.includes('fn_tao_phieu_phan_loai')) {
      return { rows: [{ form_id: '88' }] };
    }
    if (sql.includes('fn_nop_phieu_phan_loai')) {
      return { rows: [] };
    }
    if (sql.includes('fn_xac_nhan_phan_loai')) {
      return { rows: [] };
    }
    if (sql.includes('FROM public.v_doi_chieu_phan_loai')) {
      return {
        rows: [{
          ma_phieu: '88',
          ma_ho_so: '55',
          ma_benh_nhan: '3',
          ma_code_mau: 'PHAN_LOAI_V1',
          phien_ban_mau: 1,
          phien_ban_quy_tac: 'EAACI_6W_V1',
          ket_qua_goi_y: 'MAN',
          ket_qua_bac_si_chot: 'TUY_CHINH',
          khop: false,
          ma_nguoi_xac_nhan: '2',
          thoi_diem_xac_nhan: '2026-12-16T08:05:00Z',
        }],
      };
    }

    // Answers & submit
    if (sql.includes('fn_luu_cau_tra_loi')) {
      if (String(values[1]).includes('UNKNOWN_CODE')) {
        throw Object.assign(new Error('Câu hỏi UNKNOWN_CODE không thuộc mẫu của phiếu'), { code: 'P0001' });
      }
      return { rows: [{ saved: 1 }] };
    }
    if (sql.includes('fn_doc_cau_tra_loi($1::bigint)')) {
      return { rows: [{ answers: { Q_SYMPTOM: 'Sẩn phù toàn thân' } }] };
    }
    if (sql.includes('fn_nop_phieu(')) {
      if (missingMandatoryOnSubmit) {
        throw Object.assign(new Error('Chưa trả lời câu bắt buộc: Q_SYMPTOM'), { code: 'P0001' });
      }
      return { rows: [] };
    }

    // Lookup patient, staff, template, record, visit, form
    if (sql.includes('AS medical_record_id')) {
      return { rows: recordDetail ? [recordDetail] : [] };
    }
    if (sql.includes('FROM public.benhnhan WHERE ma_benh_nhan = $1')) {
      return { rows: [{ id: values[0] }] };
    }
    if (sql.includes('FROM public.nhanvien WHERE ma_nhan_vien = $1')) {
      return { rows: [{ branch_id: '1' }] };
    }
    if (sql.includes('FROM public.maubieu')) {
      return { rows: templateRow ? [templateRow] : [] };
    }
    if (sql.includes('INSERT INTO public.hosobenhan')) {
      return {
        rows: [{
          id: '55',
          patient_id: values[0],
          kind: values[1],
          status: 'draft',
        }],
      };
    }
    if (sql.includes('INSERT INTO public.phienkham')) {
      return { rows: [{ visit_id: '91' }] };
    }
    if (sql.includes('INSERT INTO public.phieutraloi')) {
      return { rows: [{ id: '105', template_id: '12', type: 'BENH_AN', status: 'DANG_TRA_LOI' }] };
    }
    if (sql.includes('FROM public.phienkham v WHERE v.ma_ho_so = $1 LIMIT 1')) {
      return { rows: lockRow?.has_visit ? [{}] : [] };
    }
    if (sql.includes('FOR UPDATE OF h')) {
      return { rows: lockRow ? [lockRow] : [] };
    }
    if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) {
      return { rows: [{ id: '55', patient_id: '3', status: 'in_progress', kind: 'TUY_CHINH' }] };
    }
    if (sql.includes('SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2')) {
      return { rows: String(values[1]) === '2' ? [{}] : [] };
    }
    if (sql.includes('FROM public.hosobenhan h JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so WHERE h.ma_benh_nhan = $1 AND pk.ma_bac_si = $2')) {
      return { rows: String(values[1]) === '2' ? [{}] : [] };
    }
    if (sql.includes('FROM public.phieutraloi WHERE ma_phieu = $1 AND ma_ho_so = $2')) {
      return { rows: [{ id: values[0], template_id: '12', type: 'BENH_AN', status: 'DANG_TRA_LOI' }] };
    }
    if (sql.includes('FROM public.phieutraloi WHERE ma_ho_so = $1')) {
      return { rows: [{ id: '105', template_id: '12', type: 'BENH_AN', status: 'DANG_TRA_LOI' }] };
    }
    if (sql.includes('AS medical_record_id')) {
      return { rows: recordDetail ? [recordDetail] : [] };
    }

    return { rows: [] };
  };

  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who') || 'doc1';
    if (who === 'patient') req.auth = { patient_id: '3', person_id: '3', account_id: '30' };
    else if (who === 'doc2') req.auth = { staff_id: '9', person_id: '9', account_id: '90', role_name: 'bac_si' };
    else req.auth = { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si' };
    next();
  };
  const authorize = () => (_req, _res, next) => next();

  const routers = createSheetRecordRouters({ pool, authenticate, authorize, patientSignupRoleId: '4' });
  const app = express();
  app.use(express.json());
  app.use('/api/v1/medical_records', routers.records);
  app.use(errorHandler);
  return { app, calls };
}

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, who) => fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { 'x-who': who } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));
}

test('medrec02 POST /api/v1/medical_records/classify persists PHAN_LOAI form and suggests MAN (>=6w) or CAP', async (t) => {
  const h = buildHarness();
  const call = await serve(t, h.app);

  // Empty answers -> 400 / 1002 (from 4006)
  const empty = await call('POST', '/api/v1/medical_records/classify', { answers: [] }, 'patient');
  assert.deepEqual([empty.status, empty.body.code], [400, pc('4006')]);

  // Unknown question -> 404 / 9992 (from 4008)
  const unknown = await call('POST', '/api/v1/medical_records/classify', {
    answers: [{ question_code: 'UNKNOWN_CODE', value: 'yes' }],
  }, 'patient');
  assert.deepEqual([unknown.status, unknown.body.code], [404, pc('4008')]);

  // Chronic (>= 6 weeks) -> MAN
  const chronic = await call('POST', '/api/v1/medical_records/classify', {
    answers: [{ question_code: 'DURATION_WEEKS', value: 8 }],
  }, 'patient');
  assert.deepEqual([chronic.status, chronic.body.code], [200, '1000']);
  assert.equal(chronic.body.data.suggested_type, 'MAN');
  assert.equal(chronic.body.data.template_id, 'MAN');
  assert.equal(chronic.body.data.classification_form_id, '88');
  assert.ok(h.calls.some((c) => c.sql.includes('fn_tao_phieu_phan_loai')));
  assert.ok(h.calls.some((c) => c.sql.includes('fn_nop_phieu_phan_loai') && c.values[1] === 'MAN'));

  // Acute (< 6 weeks) -> CAP
  const acute = await call('POST', '/api/v1/medical_records/classify', {
    answers: [{ question_code: 'DURATION_WEEKS', value: 2 }],
  }, 'patient');
  assert.equal(acute.status, 200);
  assert.equal(acute.body.data.suggested_type, 'CAP');
});

test('POST /:id/confirm-classification and GET /:id/classifications enforce assigned doctor/open record and bridge classification forms', async (t) => {
  const h = buildHarness({ lockRow: { id: '55', patient_id: '3', kind: 'TUY_CHINH', initial_template_id: '12', status: 'in_progress', has_visit: true } });
  const call = await serve(t, h.app);

  // Unassigned doctor (doc2) cannot confirm classification -> 403 / 1009 (from 3105)
  const unassigned = await call('POST', '/api/v1/medical_records/55/confirm-classification', {
    classification_form_id: '88',
  }, 'doc2');
  assert.deepEqual([unassigned.status, unassigned.body.code], [403, pc('3105')]);

  // Completed record rejects confirm-classification -> 409 / 1010 (from 4003)
  const closedH = buildHarness({ lockRow: { id: '55', patient_id: '3', kind: 'TUY_CHINH', initial_template_id: '12', status: 'completed', has_visit: true } });
  const callClosed = await serve(t, closedH.app);
  const onClosed = await callClosed('POST', '/api/v1/medical_records/55/confirm-classification', {
    classification_form_id: '88',
  }, 'doc1');
  assert.deepEqual([onClosed.status, onClosed.body.code], [409, pc('4003')]);

  const confirmed = await call('POST', '/api/v1/medical_records/55/confirm-classification', {
    classification_form_id: '88',
  }, 'doc1');
  assert.deepEqual([confirmed.status, confirmed.body.code], [200, '1000']);
  assert.equal(confirmed.body.data.classification_form_id, '88');
  assert.ok(h.calls.some((c) => c.sql.includes("set_config('mayday.ma_nguoi'") && c.values[0] === '2'));
  assert.ok(h.calls.some((c) => c.sql.includes('FOR UPDATE OF h')));
  assert.ok(h.calls.some((c) => c.sql.includes('fn_xac_nhan_phan_loai')));

  const list = await call('GET', '/api/v1/medical_records/55/classifications', undefined, 'doc1');
  assert.equal(list.status, 200);
  assert.equal(list.body.data.items.length, 1);
  assert.equal(list.body.data.items[0].ket_qua_goi_y, 'MAN');

  // Owning patient can read classifications; unassigned doctor (doc2) gets 403/3105 on both classifications and answers
  const listPatient = await call('GET', '/api/v1/medical_records/55/classifications', undefined, 'patient');
  assert.equal(listPatient.status, 200);
  const listUnassigned = await call('GET', '/api/v1/medical_records/55/classifications', undefined, 'doc2');
  assert.deepEqual([listUnassigned.status, listUnassigned.body.code], [403, pc('3105')]);
  const ansUnassigned = await call('GET', '/api/v1/medical_records/55/answers', undefined, 'doc2');
  assert.deepEqual([ansUnassigned.status, ansUnassigned.body.code], [403, pc('3105')]);
  const ansAssigned = await call('GET', '/api/v1/medical_records/55/answers', undefined, 'doc1');
  assert.equal(ansAssigned.status, 200);
});

test('medrec03 POST /api/v1/medical_records creates TUY_CHINH record without CAP/MAN subtypes, saves answers, and maps 42501 to 403/1009', async (t) => {
  const h = buildHarness();
  const call = await serve(t, h.app);

  const created = await call('POST', '/api/v1/medical_records', {
    patient_id: '3',
    template_id: '12',
    answers: [{ question_id: 'Q_SYMPTOM', answer_text: 'Sẩn phù toàn thân' }],
  }, 'doc1');

  assert.deepEqual([created.status, created.body.code], [201, '1000']);
  assert.equal(created.body.data.record_type, 'TUY_CHINH');
  assert.equal(created.body.data.template_id, '12');

  // Must NEVER insert into benhanmaydaycap / benhanmaydayman / phienkhamcap / phienkhamman
  assert.equal(
    h.calls.some((c) => /benhanmaydaycap|benhanmaydayman|phienkhamcap|phienkhamman/.test(c.sql)),
    false,
    'TUY_CHINH must not insert CAP/MAN subtype rows',
  );
  assert.ok(h.calls.some((c) => c.sql.includes("set_config('mayday.ma_nguoi'") && c.values[0] === '2'));
  assert.ok(h.calls.some((c) => c.sql.includes('INSERT INTO public.hosobenhan') && c.values.includes('TUY_CHINH')));
  assert.ok(h.calls.some((c) => c.sql.includes('INSERT INTO public.phienkham') && c.values.includes('12')));
  assert.ok(h.calls.some((c) => c.sql.includes('INSERT INTO public.phieutraloi')));
  assert.ok(h.calls.some((c) => c.sql.includes('fn_luu_cau_tra_loi')));

  // POST /:id/answers alias & POST /:id/forms/:formId/submit (fn_nop_phieu)
  const postAns = await call('POST', '/api/v1/medical_records/55/answers', {
    form_id: '105',
    answers: [{ question_id: 'Q_SYMPTOM', answer_text: 'Sẩn phù toàn thân' }],
  }, 'doc1');
  assert.equal(postAns.status, 200);

  const subRes = await call('POST', '/api/v1/medical_records/55/forms/105/submit', {}, 'doc1');
  assert.deepEqual([subRes.status, subRes.body.code, subRes.body.data.status], [200, '1000', 'DA_NOP']);

  // Missing mandatory question on submit -> 400 / 1002 (from 4006)
  const missingReq = await serve(t, buildHarness({ missingMandatoryOnSubmit: true }).app);
  const failSub = await missingReq('POST', '/api/v1/medical_records/55/forms/105/submit', {}, 'doc1');
  assert.deepEqual([failSub.status, failSub.body.code], [400, pc('4006')]);

  // Non-existent hosobenhan column chief_complaint / trieu_chung_chinh must be rejected with 400 / 1004 (2003), never inserted
  const badCol = await call('POST', '/api/v1/medical_records', {
    patient_id: '3',
    template_id: '12',
    chief_complaint: 'Ngứa',
  }, 'doc1');
  assert.deepEqual([badCol.status, badCol.body.code], [400, pc('2003')]);
  assert.equal(h.calls.some((c) => c.sql.includes('trieu_chung_chinh')), false);

  // Builtin CAP/MAN with dynamic answers or patient sending staff-only fields must be refused (not silently dropped)
  const capWithAnswers = await call('POST', '/api/v1/medical_records', {
    patient_id: '3',
    template_id: 'CAP',
    answers: [{ question_id: 'Q_SYMPTOM', answer_text: 'Sẩn phù' }],
  }, 'doc1');
  assert.deepEqual([capWithAnswers.status, capWithAnswers.body.code], [400, pc('2003')]);

  const patientWithStaffFields = await call('POST', '/api/v1/medical_records', {
    template_id: 'CAP',
    room_id: '10',
  }, 'patient');
  assert.deepEqual([patientWithStaffFields.status, patientWithStaffFields.body.code], [400, pc('2003')]);

  const patientWithBenhAn = await call('POST', '/api/v1/medical_records', {
    template_id: '12',
  }, 'patient');
  assert.deepEqual([patientWithBenhAn.status, patientWithBenhAn.body.code], [403, pc('3103')]);

  // DB 42501 when another doctor uses a RIENG_TU template -> 403 / 1009 (from 3103)
  const forbiddenH = buildHarness({ fail42501: true });
  const callForbidden = await serve(t, forbiddenH.app);
  const denied = await callForbidden('POST', '/api/v1/medical_records', {
    patient_id: '3',
    template_id: '12',
  }, 'doc2');
  assert.deepEqual([denied.status, denied.body.code], [403, pc('3103')]);
});

test('POST /api/v1/medical_records/:id/accept on pending TUY_CHINH sets actor context, passes ma_mau = ma_mau_ban_dau, and skips subtype tables', async (t) => {
  const h = buildHarness();
  const call = await serve(t, h.app);

  const accepted = await call('POST', '/api/v1/medical_records/55/accept', undefined, 'doc1');
  assert.deepEqual([accepted.status, accepted.body.code], [200, '1000']);
  assert.equal(accepted.body.data.status, 'in_progress');
  assert.ok(h.calls.some((c) => c.sql.includes("set_config('mayday.ma_nguoi'") && c.values[0] === '2'));
  assert.ok(h.calls.some((c) => c.sql.includes('INSERT INTO public.phienkham') && c.values.includes('12')));
  assert.equal(
    h.calls.some((c) => /phienkhamcap|phienkhamman/.test(c.sql)),
    false,
    'Accepting TUY_CHINH must not insert phienkhamcap/phienkhamman',
  );
});

test('Task 1: classifyRecord sets mayday.ma_nguoi actor context inside transaction', async (t) => {
  const h = buildHarness();
  const call = await serve(t, h.app);
  const res = await call('POST', '/api/v1/medical_records/classify', {
    patient_id: '3',
    answers: { THOI_GIAN_TUAN: 2, AGE: 35 },
  }, 'doc1');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.suggested_type, 'CAP');
  assert.ok(h.calls.some((c) => c.sql.includes("set_config('mayday.ma_nguoi'") && c.inTx === true && c.values[0] === '2'));
});
