const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createFormsRouter, createRecordFormsHandlers } = require('../src/modules/forms/forms.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

function setup({
  templateTree = { ma_mau: 1, ma_code: 'PHAN_LOAI_V1', phien_ban: 1, loai_mau: 'PHAN_LOAI', ten_mau: 'Bo phan loai', trang_thai: 'DANG_DUNG', phan: [] },
  classifyTree = null,
  templateRow = { id: '1', code: 'PHAN_LOAI_V1', version: 1, type: 'PHAN_LOAI', name: 'Bo phan loai', description: null, status: 'NHAP' },
  sectionRow = { id: '10', template_id: '1', title: 'Phan 1', description: null, order: 1, template_status: 'NHAP' },
  questionRow = { id: '100', template_id: '1', section_id: '10', code: 'DURATION_WEEKS', content: 'Thoi gian?', type: 'SO', required: true, order: 1, template_status: 'NHAP' },
  recordRow = { id: '5', patient_id: '3', status: 'in_progress' },
  formRow = { id: '50', template_id: '1', type: 'KHAO_SAT', status: 'DANG_TRA_LOI' },
  questionParents = [],
  mine = true,
  failSql = null,
} = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (failSql && sql.includes(failSql.match)) throw Object.assign(new Error(failSql.message || 'DB err'), { code: failSql.code });
    if (sql.includes('FROM public.danhmucloaimau')) return { rows: [{ code: 'PHAN_LOAI', name: 'Phan loai benh an', description: null }] };
    if (sql.includes('fn_bo_cau_hoi_phan_loai')) return { rows: [{ template: classifyTree }] };
    if (sql.includes('fn_cau_truc_mau')) return { rows: [{ template: templateTree }] };
    if (sql.includes('fn_phat_hanh_mau')) return { rows: [] };
    if (sql.includes('INSERT INTO public.maubieu')) return { rows: [{ ...templateRow, id: '1' }] };
    if (sql.includes('SELECT ma_mau::text AS id, ma_code AS code') && sql.includes('WHERE ma_mau = $1')) return { rows: templateRow ? [templateRow] : [] };
    if (sql.includes('SELECT ma_mau::text AS id, ma_code AS code')) return { rows: templateRow ? [templateRow] : [] };
    if (sql.includes('UPDATE public.maubieu')) return { rows: templateRow ? [{ ...templateRow, name: values[0] || templateRow.name }] : [] };
    if (sql.includes('DELETE FROM public.maubieu')) return { rows: templateRow ? [{ id: '1' }] : [] };
    if (sql.includes('INSERT INTO public.phanmau')) return { rows: [{ id: '10', template_id: '1', title: values[1], description: values[2], order: values[3] }] };
    if (sql.includes('FROM public.phanmau p JOIN public.maubieu m')) return { rows: sectionRow ? [sectionRow] : [] };
    if (sql.includes('UPDATE public.phanmau')) return { rows: [{ id: '10', template_id: '1', title: 'Updated', description: null, order: 1 }] };
    if (sql.includes('DELETE FROM public.phanmau')) return { rows: [{ id: '10' }] };
    if (sql.includes('INSERT INTO public.cauhoi')) return { rows: [{ id: '100', template_id: values[0], section_id: values[1], code: values[2], content: values[3], type: values[4], required: values[5], order: values[6] }] };
    if (sql.includes('INSERT INTO public.luachon')) return { rows: [{ id: '200', code: values[2], content: values[3], order: values[4] }] };
    if (sql.includes('FROM public.cauhoi q JOIN public.maubieu m')) return { rows: questionRow ? [questionRow] : [] };
    if (sql.includes('FROM public.cauhoi WHERE ma_mau = $1')) return { rows: questionParents };
    if (sql.includes('UPDATE public.cauhoi')) return { rows: [{ ...questionRow, content: 'Updated?' }] };
    if (sql.includes('DELETE FROM public.cauhoi')) return { rows: [{ id: '100' }] };
    if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) return { rows: recordRow ? [recordRow] : [] };
    if (sql.includes('SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2')) return { rows: mine ? [{}] : [] };
    if (sql.includes('FROM public.v_doi_chieu_phan_loai')) return { rows: [{ ma_phieu: '88', ma_ho_so: '5', ma_benh_nhan: '3', ket_qua_goi_y: 'MAN' }] };
    if (sql.includes('fn_doc_cau_tra_loi(p.ma_phieu)')) return { rows: formRow ? [{ form_id: '50', template_id: '1', type: formRow.type, status: 'DANG_TRA_LOI', created_at: '2026-12-14T10:00:00Z', submitted_at: null, answers: { DURATION_WEEKS: 8 } }] : [] };
    if (sql.includes('FROM public.phieutraloi WHERE ma_phieu = $1 AND ma_ho_so = $2')) return { rows: formRow ? [formRow] : [] };
    if (sql.includes('FROM public.phieutraloi') && sql.includes('WHERE ma_ho_so = $1 AND ma_mau = $2')) return { rows: formRow ? [formRow] : [] };
    if (sql.includes('FROM public.phieutraloi WHERE ma_ho_so = $1 AND trang_thai')) return { rows: formRow ? [formRow] : [] };
    if (sql.includes('INSERT INTO public.phieutraloi')) return { rows: [{ id: '50', template_id: '1', type: values[1] || 'KHAO_SAT', status: 'DANG_TRA_LOI' }] };
    if (sql.includes('fn_luu_cau_tra_loi')) return { rows: [{ saved: 1 }] };
    if (sql.includes('fn_doc_cau_tra_loi($1::bigint)')) return { rows: [{ answers: { DURATION_WEEKS: 8 } }] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'patient' ? { patient_id: '3', person_id: '3', account_id: '30' }
      : who === 'other' ? { patient_id: '4', person_id: '4', account_id: '40' }
        : who === 'dual' ? { staff_id: '2', patient_id: '3', person_id: '3', account_id: '20' }
          : { staff_id: '2', person_id: '2', account_id: '20' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };

  const app = express();
  app.use(express.json());
  app.use('/templates', createFormsRouter({ pool, authenticate, authorize }));
  const rec = createRecordFormsHandlers({ pool });
  const recRouter = express.Router();
  recRouter.use(authenticate);
  recRouter.get('/classify-questions', authorize('records.read'), rec.classifyQuestions);
  recRouter.get('/:id/classifications', authorize('records.read'), rec.listClassifications);
  recRouter.get('/:id/answers', authorize('records.read'), rec.getAnswers);
  recRouter.put('/:id/answers', authorize('records.write'), rec.putAnswers);
  recRouter.post('/:id/forms/:formId/submit', authorize('records.write'), rec.submitForm);
  app.use('/medical_records', recRouter);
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

const pair = (r) => [r.status, r.body.code];

test('Slide 11 templates CRUD + publish enforce staff-only, validation, duplicate (4102), and active lock (4105)', async (t) => {
  const ok = setup();
  const call = await serve(t, ok.app);
  assert.deepEqual(pair(await call('GET', '/templates/all', undefined, 'patient')), [403, pc('3101')]);
  assert.equal((await call('GET', '/templates/types')).status, 200);
  assert.equal((await call('GET', '/templates/all')).status, 200);
  assert.equal((await call('GET', '/templates/1')).status, 200);

  const created = await call('POST', '/templates', { code_template: 'PHAN_LOAI_V1', name: 'Bo phan loai' });
  assert.deepEqual([created.status, created.body.code], [201, '1000']);
  assert.equal((await call('PUT', '/templates/1', { name: 'Moi' })).status, 200);
  assert.equal((await call('POST', '/templates/1/publish')).status, 200);
  assert.equal((await call('DELETE', '/templates/1')).status, 200);

  const dup = await serve(t, setup({ failSql: { match: 'INSERT INTO public.maubieu', code: '23505' } }).app);
  assert.deepEqual(pair(await dup('POST', '/templates', { code_template: 'PHAN_LOAI_V1', name: 'Dup' })), [409, pc('4102')]);

  const active = await serve(t, setup({ templateRow: { id: '1', code: 'X', version: 1, type: 'PHAN_LOAI', name: 'X', status: 'DANG_DUNG' } }).app);
  assert.deepEqual(pair(await active('DELETE', '/templates/1')), [409, pc('4105')]);
  assert.deepEqual(pair(await active('PUT', '/templates/1', { name: 'Edit' })), [409, pc('4105')]);

  const missing = await serve(t, setup({ templateTree: null, templateRow: null }).app);
  assert.deepEqual(pair(await missing('GET', '/templates/99')), [404, pc('4101')]);
});

test('Slide 11 sections and questions CRUD create options atomically and block edits on published templates', async (t) => {
  const ok = setup();
  const call = await serve(t, ok.app);
  assert.equal((await call('POST', '/templates/1/sections', { title: 'Phan 1', order: 1 })).status, 201);
  assert.equal((await call('PUT', '/templates/sections/10', { title: 'Phan 1 moi' })).status, 200);
  assert.equal((await call('DELETE', '/templates/sections/10')).status, 200);

  const qRes = await call('POST', '/templates/sections/10/questions', {
    code: 'SYMPTOM_TYPE',
    content: 'Loai trieu chung?',
    type: 'CHON_MOT',
    order: 1,
    options: [{ code: 'SAN_PHU', content: 'San phu', order: 1 }],
  });
  assert.deepEqual([qRes.status, qRes.body.code], [201, '1000']);
  assert.ok(ok.calls.some((c) => c.sql?.includes('INSERT INTO public.luachon')));
  assert.equal((await call('PUT', '/templates/questions/100', { content: 'Cap nhat?' })).status, 200);
  assert.equal((await call('DELETE', '/templates/questions/100')).status, 200);

  const missingSec = await serve(t, setup({ sectionRow: null }).app);
  assert.deepEqual(pair(await missingSec('PUT', '/templates/sections/99', { title: 'x' })), [404, pc('4103')]);
  const missingQ = await serve(t, setup({ questionRow: null }).app);
  assert.deepEqual(pair(await missingQ('DELETE', '/templates/questions/99')), [404, pc('4104')]);
});

test('medrec01, medrec08, medrec10 read classify questions and read/write record answers with scope checks', async (t) => {
  const ok = setup();
  const call = await serve(t, ok.app);
  const emptyClassify = await call('GET', '/medical_records/classify-questions', undefined, 'patient');
  assert.deepEqual([emptyClassify.status, emptyClassify.body.data], [200, { ma_mau: null, phan: [] }]);

  const getAns = await call('GET', '/medical_records/5/answers', undefined, 'patient');
  assert.deepEqual([getAns.status, getAns.body.data.medical_record_id, getAns.body.data.forms.length], [200, '5', 1]);
  assert.deepEqual(pair(await call('GET', '/medical_records/5/answers', undefined, 'other')), [403, pc('3106')]);

  const putAns = await call('PUT', '/medical_records/5/answers', { form_id: '50', answers: { DURATION_WEEKS: 8 } });
  assert.deepEqual([putAns.status, putAns.body.data], [200, { medical_record_id: '5', form_id: '50', count: 1, saved_count: 1, answers: { DURATION_WEEKS: 8 } }]);

  const putArray = await call('PUT', '/medical_records/5/answers', { form_id: '50', answers: [{ question_code: 'DURATION_WEEKS', value: 8 }] });
  assert.equal(putArray.status, 200);

  const unassigned = await serve(t, setup({ mine: false }).app);
  assert.deepEqual(pair(await unassigned('PUT', '/medical_records/5/answers', { form_id: '50', answers: { DURATION_WEEKS: 8 } })), [403, pc('3105')]);

  const completed = await serve(t, setup({ recordRow: { id: '5', patient_id: '3', status: 'completed' } }).app);
  assert.deepEqual(pair(await completed('PUT', '/medical_records/5/answers', { form_id: '50', answers: { DURATION_WEEKS: 8 } })), [409, pc('4003')]);

  // Regression: dual-identity staff+patient can answer own record even when not assigned as doctor
  const dual = await serve(t, setup({ mine: false }).app);
  assert.equal((await dual('PUT', '/medical_records/5/answers', { form_id: '50', answers: { DURATION_WEEKS: 8 } }, 'dual')).status, 200);

  // Regression: strict boolean/numeric validation & template row locking
  assert.deepEqual(pair(await call('POST', '/templates/sections/10/questions', { code: 'Q1', content: 'A?', type: 'SO', required: 'false', order: 1 })), [400, pc('2002')]);
  assert.deepEqual(pair(await call('POST', '/templates/sections/10/questions', { code: 'Q1', content: 'A?', type: 'SO', order: true })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/templates/sections/10/questions', { code: 'Q1', content: 'A?', type: 'SO', order: 1, min_value: '' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/templates/sections/10/questions', { code: 'Q1', content: 'A?', type: 'SO', order: 1, min_value: false })), [400, pc('2003')]);
  const lockCheck = setup();
  const callLock = await serve(t, lockCheck.app);
  await callLock('PUT', '/templates/1', { name: 'Locked' });
  assert.ok(lockCheck.calls.some((c) => c.sql?.includes('FROM public.maubieu') && c.sql?.includes('FOR UPDATE')));
});

test('forms validation rejects non-SO bounds/empty choice options on update and NUL in JSONB inputs', () => {
  const { updateQuestionInput, putAnswersInput } = require('../src/modules/forms/forms.validation');
  assert.throws(() => updateQuestionInput({ min_value: 1 }, 'CHU'), (err) => err.status === 400 && err.code === '2003');
  assert.throws(() => updateQuestionInput({ min_value: 10, max_value: 2 }, 'SO'), (err) => err.status === 400 && err.code === '2003');
  assert.throws(() => updateQuestionInput({ options: [] }, 'CHON_MOT'), (err) => err.status === 400 && err.code === '2003');
  assert.deepEqual(
    updateQuestionInput({ parent_question_id: null, display_condition: null }, 'CHU'),
    { changes: { parentQuestionId: null, displayCondition: null }, options: undefined },
  );
  assert.throws(() => putAnswersInput({ template_id: '1', answers: { Q1: 'bad\0val' } }), (err) => err.status === 400 && err.code === '2003');
});

test('Task 1: blocks patient BENH_AN tampering, enforces visit ownership, checks private BENH_AN visibility, and fixes numeric classify rule', async (t) => {
  const { evaluateSuggestedRecordType } = require('../src/modules/forms/forms.validation');
  assert.equal(evaluateSuggestedRecordType({ AGE: 28, ITCH_NRS: 7, THOI_GIAN_TUAN: 2 }), 'CAP');
  assert.equal(evaluateSuggestedRecordType({ THOI_GIAN_TUAN: 6 }), 'MAN');

  // 1) Patient cannot overwrite or submit an existing BENH_AN form (via form_id or single-draft fallback)
  const benhAnSetup = setup({
    formRow: { id: '50', template_id: '12', type: 'BENH_AN', visit_id: '91', status: 'DANG_TRA_LOI' },
    mine: true,
  });
  const callBenhAn = await serve(t, benhAnSetup.app);
  assert.deepEqual(pair(await callBenhAn('PUT', '/medical_records/5/answers', { form_id: '50', answers: { Q1: 'tamper' } }, 'patient')), [403, pc('3103')]);
  assert.deepEqual(pair(await callBenhAn('POST', '/medical_records/5/forms/50/submit', {}, 'patient')), [403, pc('3103')]);

  // 2) Doctor cannot overwrite or submit a visit-bound BENH_AN form belonging to another doctor's visit
  assert.deepEqual(pair(await callBenhAn('PUT', '/medical_records/5/answers', { form_id: '50', answers: { Q1: 'other-doc' } })), [404, pc('4001')]);
  assert.deepEqual(pair(await callBenhAn('POST', '/medical_records/5/forms/50/submit', {})), [404, pc('4001')]);

  // 3) Doctor B cannot create a form from Doctor A's RIENG_TU BENH_AN template
  const privateTplSetup = setup({
    formRow: null,
    templateRow: { id: '12', code: 'BA_PRIVATE', version: 1, type: 'BENH_AN', name: 'Private', status: 'DANG_DUNG', visibility: 'RIENG_TU', created_by: '99' },
  });
  const callPrivate = await serve(t, privateTplSetup.app);
  assert.deepEqual(pair(await callPrivate('PUT', '/medical_records/5/answers', { template_id: '12', answers: { Q1: 'x' } })), [403, pc('3103')]);
});

test('S2-11: POST /templates/:template_id/retire transitions DANG_DUNG to NGUNG_DUNG and enforces role, author, and status checks', async (t) => {
  // Patient forbidden
  const activePhanLoai = setup({
    templateRow: { id: '23', code: 'PHAN_LOAI_V1', version: 1, type: 'PHAN_LOAI', name: 'Bo phan loai', status: 'DANG_DUNG', created_by: '2' },
    templateTree: { ma_mau: 23, ma_code: 'PHAN_LOAI_V1', phien_ban: 1, loai_mau: 'PHAN_LOAI', ten_mau: 'Bo phan loai', trang_thai: 'NGUNG_DUNG', phan: [] },
  });
  const callActive = await serve(t, activePhanLoai.app);
  assert.deepEqual(pair(await callActive('POST', '/templates/23/retire', {}, 'patient')), [403, pc('3101')]);

  // Active PHAN_LOAI succeeds and updates trang_thai = 'NGUNG_DUNG'
  const okRes = await callActive('POST', '/templates/23/retire', {});
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.data.trang_thai, 'NGUNG_DUNG');
  assert.ok(activePhanLoai.calls.some((c) => c.sql?.includes("trang_thai = 'NGUNG_DUNG'")));

  // NHAP template rejected with 409/4105
  const draftTpl = setup({ templateRow: { id: '24', code: 'DRAFT_1', version: 1, type: 'PHAN_LOAI', name: 'Draft', status: 'NHAP' } });
  const callDraft = await serve(t, draftTpl.app);
  assert.deepEqual(pair(await callDraft('POST', '/templates/24/retire', {})), [409, pc('4105')]);

  // BENH_AN owned by another doctor rejected with 403/3103
  const otherBenhAn = setup({
    templateRow: { id: '25', code: 'BA_OTHER', version: 1, type: 'BENH_AN', name: 'Other', status: 'DANG_DUNG', created_by: '99' },
  });
  const callOther = await serve(t, otherBenhAn.app);
  assert.deepEqual(pair(await callOther('POST', '/templates/25/retire', {})), [403, pc('3103')]);

  // Missing template -> 404/4101
  const missing = setup({ templateRow: null });
  const callMissing = await serve(t, missing.app);
  assert.deepEqual(pair(await callMissing('POST', '/templates/999/retire', {})), [404, pc('4101')]);
});

test('Task 4 (#2): GET /answers and GET /classifications block unassigned staff (403/3105) while allowing assigned doctor and owning patient', async (t) => {
  const unassigned = setup({ mine: false });
  const callUnassigned = await serve(t, unassigned.app);
  assert.deepEqual(pair(await callUnassigned('GET', '/medical_records/5/answers')), [403, pc('3105')]);
  assert.deepEqual(pair(await callUnassigned('GET', '/medical_records/5/classifications')), [403, pc('3105')]);
  assert.deepEqual(pair(await callUnassigned('GET', '/medical_records/5/classifications', undefined, 'other')), [403, pc('3106')]);
  // Owning patient and dual-identity owner still succeed even when mine is false
  assert.equal((await callUnassigned('GET', '/medical_records/5/answers', undefined, 'patient')).status, 200);
  assert.equal((await callUnassigned('GET', '/medical_records/5/classifications', undefined, 'patient')).status, 200);
  assert.equal((await callUnassigned('GET', '/medical_records/5/answers', undefined, 'dual')).status, 200);
  assert.equal((await callUnassigned('GET', '/medical_records/5/classifications', undefined, 'dual')).status, 200);

  const assigned = setup({ mine: true });
  const callAssigned = await serve(t, assigned.app);
  assert.equal((await callAssigned('GET', '/medical_records/5/answers')).status, 200);
  assert.equal((await callAssigned('GET', '/medical_records/5/classifications')).status, 200);
});

test('Task 4 (#17): rejects PHAN_LOAI on putRecordAnswers (template_id, form_id, single-draft) and submitRecordForm without invoking fn_nop_phieu', async (t) => {
  // By template_id pointing to a PHAN_LOAI template
  const byTpl = setup({
    formRow: null,
    templateRow: { id: '1', code: 'PHAN_LOAI_V1', version: 1, type: 'PHAN_LOAI', name: 'Bo phan loai', status: 'DANG_DUNG' },
  });
  const callByTpl = await serve(t, byTpl.app);
  assert.deepEqual(pair(await callByTpl('PUT', '/medical_records/5/answers', { template_id: '1', answers: { DURATION_WEEKS: 8 } })), [400, pc('2003')]);
  assert.equal(byTpl.calls.some((c) => c.sql?.includes('INSERT INTO public.phieutraloi') || c.sql?.includes('fn_luu_cau_tra_loi')), false);

  // By form_id pointing to a PHAN_LOAI form
  const byForm = setup({
    formRow: { id: '50', template_id: '1', type: 'PHAN_LOAI', status: 'DANG_TRA_LOI' },
  });
  const callByForm = await serve(t, byForm.app);
  assert.deepEqual(pair(await callByForm('PUT', '/medical_records/5/answers', { form_id: '50', answers: { DURATION_WEEKS: 8 } })), [400, pc('2003')]);
  assert.equal(byForm.calls.some((c) => c.sql?.includes('fn_luu_cau_tra_loi')), false);

  // Single-draft fallback resolving a PHAN_LOAI draft
  assert.deepEqual(pair(await callByForm('PUT', '/medical_records/5/answers', { answers: { DURATION_WEEKS: 8 } })), [400, pc('2003')]);
  assert.equal(byForm.calls.some((c) => c.sql?.includes('fn_luu_cau_tra_loi')), false);

  // submitRecordForm on PHAN_LOAI rejects 409/4009 without calling fn_nop_phieu
  assert.deepEqual(pair(await callByForm('POST', '/medical_records/5/forms/50/submit', {})), [409, pc('4009')]);
  assert.equal(byForm.calls.some((c) => c.sql?.includes('fn_nop_phieu')), false);
});

test('Task 4 (#18): updateQuestion detects 2-node and 3-node parent branching cycles and permits non-cyclic parent updates', async (t) => {
  // 2-node cycle: Q1 (101) -> Q2 (102) -> Q1 (101)
  const twoNode = setup({
    questionRow: { id: '101', template_id: '1', section_id: '10', code: 'Q1', content: 'Q1?', type: 'CHU', required: true, order: 1, template_status: 'NHAP' },
    questionParents: [
      { id: '101', parent_id: null },
      { id: '102', parent_id: '101' },
    ],
  });
  const callTwo = await serve(t, twoNode.app);
  assert.deepEqual(pair(await callTwo('PUT', '/templates/questions/101', { parent_question_id: '102' })), [400, pc('2003')]);
  assert.equal(twoNode.calls.some((c) => c.sql?.includes('UPDATE public.cauhoi')), false);

  // 3-node cycle: Q1 (101) -> Q3 (103) -> Q2 (102) -> Q1 (101)
  const threeNode = setup({
    questionRow: { id: '101', template_id: '1', section_id: '10', code: 'Q1', content: 'Q1?', type: 'CHU', required: true, order: 1, template_status: 'NHAP' },
    questionParents: [
      { id: '101', parent_id: null },
      { id: '102', parent_id: '101' },
      { id: '103', parent_id: '102' },
    ],
  });
  const callThree = await serve(t, threeNode.app);
  assert.deepEqual(pair(await callThree('PUT', '/templates/questions/101', { parent_question_id: '103' })), [400, pc('2003')]);
  assert.equal(threeNode.calls.some((c) => c.sql?.includes('UPDATE public.cauhoi')), false);

  // Non-cyclic valid update: Q3 (103) -> Q2 (102) -> Q1 (101)
  const validChain = setup({
    questionRow: { id: '103', template_id: '1', section_id: '10', code: 'Q3', content: 'Q3?', type: 'CHU', required: true, order: 3, template_status: 'NHAP' },
    questionParents: [
      { id: '101', parent_id: null },
      { id: '102', parent_id: '101' },
      { id: '103', parent_id: null },
    ],
  });
  const callValid = await serve(t, validChain.app);
  assert.equal((await callValid('PUT', '/templates/questions/103', { parent_question_id: '102' })).status, 200);
  assert.ok(validChain.calls.some((c) => c.sql?.includes('UPDATE public.cauhoi')));
});

test('Task 4 (#28): enforces 32-bit PG integer ceiling on version/order before SQL and maps SQLSTATE 22003 to 400/2003', async (t) => {
  const h = setup();
  const call = await serve(t, h.app);

  assert.deepEqual(pair(await call('POST', '/templates', { code_template: 'T_BIG', name: 'Big', version: 2147483648 })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/templates/1/sections', { title: 'Big order', order: 2147483648 })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/templates/sections/10/questions', { code: 'Q_BIG', content: 'Big?', type: 'CHU', order: 2147483648 })), [400, pc('2003')]);
  assert.equal(h.calls.some((c) => Boolean(c.sql)), false, 'Out-of-range integer must be rejected before any SQL');

  // Maximum 32-bit signed integer is allowed
  assert.equal((await call('POST', '/templates', { code_template: 'T_MAX', name: 'Max', version: 2147483647 })).status, 201);

  // SQLSTATE 22003 from DB maps to 400/2003 rather than 500
  const overflow = setup({ failSql: { match: 'INSERT INTO public.maubieu', code: '22003', message: 'value out of range for type integer' } });
  const callOverflow = await serve(t, overflow.app);
  assert.deepEqual(pair(await callOverflow('POST', '/templates', { code_template: 'T_OVF', name: 'Overflow', version: 1 })), [400, pc('2003')]);
});

test('Final polish (#7 cross-task): putRecordAnswers with visit_id on non-BENH_AN template matches NULL-visit draft instead of duplicating', async (t) => {
  const h = setup({
    templateRow: { id: '2', code: 'KHAO_SAT_V1', version: 1, type: 'KHAO_SAT', name: 'Khao sat', description: null, status: 'DANG_DUNG' },
    formRow: { id: '55', template_id: '2', type: 'KHAO_SAT', visit_id: null, status: 'DANG_TRA_LOI' },
  });
  const call = await serve(t, h.app);
  const res = await call('PUT', '/medical_records/5/answers', { template_id: '2', visit_id: '99', answers: { Q1: 'ok' } });
  assert.equal(res.status, 200);
  const lookup = h.calls.find((c) => c.sql?.includes('FROM public.phieutraloi') && c.sql?.includes('ma_mau = $2'));
  assert.ok(lookup, 'Expected findDraftFormForTemplate lookup');
  assert.match(lookup.sql, /ma_phien_kham IS NULL/);
  assert.deepEqual(lookup.values, ['5', '2']);
  assert.equal(h.calls.some((c) => c.sql?.includes('INSERT INTO public.phieutraloi')), false);
});
