const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetLabRouters } = require('../src/modules/clinical/sheet-labs.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

function setup({
  record = { id: '5', patient_id: '3', kind: 'MAN', status: 'in_progress' },
  visit = { id: '9' },
  labReq = { id: '12', record_id: '5', visit_id: '9', doctor_id: '2', status: 'CHO_KET_QUA', priority: 'THUONG', reason: 'Kiem tra', note: null, ordered_at: '2026-12-14T10:00:00Z' },
  mine = true,
  resultRecordMatch = true,
  resultVisitId = '9',
  failFn = null,
} = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (failFn && sql.includes(failFn.match)) throw Object.assign(new Error(failFn.message), { code: failFn.code || 'P0001' });
    if (sql.includes('FROM public.danhmuccanlamsang')) {
      return { rows: [{ code: 'CRP', name: 'Dinh luong CRP', group: 'Sinh hoa', scope: 'CA_HAI', result_columns: ['ketquacanlamsang.crp'], description: null }] };
    }
    if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1') && !sql.includes('FOR UPDATE')) return { rows: record ? [record] : [] };
    if (sql.includes('FOR UPDATE OF h')) return { rows: record ? [record] : [] };
    if (sql.includes('SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2')) return { rows: mine ? [{}] : [] };
    if (sql.includes('FROM public.phienkham') && sql.includes('ma_bac_si = $2')) return { rows: visit ? [visit] : [] };
    if (sql.includes('fn_tao_chi_dinh_can_lam_sang')) return { rows: [{ id: '12' }] };
    if (sql.includes('fn_huy_chi_dinh')) return { rows: [{ cancelled: true }] };
    if (sql.includes('fn_huy_muc_chi_dinh')) return { rows: [{ cancelled: true }] };
    if (sql.includes('fn_ghi_ket_qua_chi_dinh')) return { rows: [{ linked: 2 }] };
    if (sql.includes('FROM public.chidinhcanlamsang c') && sql.includes('c.ma_chi_dinh = $1')) return { rows: labReq ? [labReq] : [] };
    if (sql.includes('FROM public.v_chidinhcanlamsang_tong_quan')) return { rows: labReq ? [{ ...labReq, item_count: 1, completed_count: 0, pending_codes: ['CRP'] }] : [] };
    if (sql.includes('FROM public.chitietchidinhcanlamsang')) return { rows: [{ id: '101', lab_request_id: '12', code: 'CRP', name: 'Dinh luong CRP', status: 'CHO_KET_QUA', result_id: null, resulted_at: null, note: null }] };
    if (sql.includes('FROM public.ketquacanlamsang k') && sql.includes('k.ma_ket_qua_can_lam_sang = $1')) {
      return { rows: resultRecordMatch ? [{ id: '50', visit_id: resultVisitId, record_id: '5' }] : [] };
    }
    if (sql.includes('FROM public.ketquacanlamsang k')) return { rows: [{ id: '50', visit_id: '9', record_id: '5', wbc: '7.5', crp: '1.2', ige_toan_phan: '120', note: null, other_tests: null }] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'patient' ? { patient_id: '3', person_id: '3', account_id: '30' }
      : who === 'other' ? { patient_id: '4', person_id: '4', account_id: '40' }
        : who === 'dual' ? { staff_id: '2', patient_id: '3', person_id: '2', account_id: '20', role_name: 'bac_si' }
          : who === 'doctor-b' ? { staff_id: '8', person_id: '8', account_id: '80', role_name: 'bac_si' }
            : { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const routers = createSheetLabRouters({ pool, authenticate, authorize });
  const app = express();
  app.use(express.json());
  app.use('/lab-requests', routers.requests);
  app.use('/lab-results', routers.results);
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

test('lab01 creates lab request via fn_tao_chi_dinh_can_lam_sang, enforces doctor assignment and active record', async (t) => {
  const ok = setup();
  const call = await serve(t, ok.app);
  assert.deepEqual(pair(await call('POST', '/lab-requests', { medical_record_id: '5', items: ['CRP'] }, 'patient')), [403, pc('3103')]);
  assert.deepEqual(pair(await call('POST', '/lab-requests', { medical_record_id: '5', items: [] })), [400, pc('8101')]);
  assert.deepEqual(pair(await call('POST', '/lab-requests', { medical_record_id: '5', items: ['bad code!'] })), [400, pc('2003')]);

  const res = await call('POST', '/lab-requests', { medical_record_id: '5', items: ['CRP', { code: 'IGE_TOAN_PHAN' }], priority: 'KHAN', reason: 'Kiem tra' });
  assert.deepEqual([res.status, res.body.code], [201, '1000']);
  assert.equal(res.body.data.lab_request_id, '12');
  const fnCall = ok.calls.find((c) => c.sql?.includes('fn_tao_chi_dinh_can_lam_sang'));
  assert.deepEqual(fnCall.values, ['9', '2', ['CRP', 'IGE_TOAN_PHAN'], 'KHAN', 'Kiem tra', null]);

  const unassigned = await serve(t, setup({ visit: null }).app);
  assert.deepEqual(pair(await unassigned('POST', '/lab-requests', { medical_record_id: '5', items: ['CRP'] })), [403, pc('3105')]);

  const completed = await serve(t, setup({ record: { id: '5', patient_id: '3', kind: 'MAN', status: 'completed' } }).app);
  assert.deepEqual(pair(await completed('POST', '/lab-requests', { medical_record_id: '5', items: ['CRP'] })), [409, pc('4003')]);

  const badScope = await serve(t, setup({ failFn: { match: 'fn_tao_chi_dinh_can_lam_sang', message: 'Mục không dùng cho bệnh án CAP: ASST' } }).app);
  assert.deepEqual(pair(await badScope('POST', '/lab-requests', { medical_record_id: '5', items: ['ASST'] })), [400, pc('2003')]);
});

test('lab02 returns lab requests with items and results; enforces patient ownership (3106)', async (t) => {
  const { app } = setup();
  const call = await serve(t, app);
  const staffRes = await call('GET', '/lab-results/5');
  assert.deepEqual([staffRes.status, staffRes.body.code], [200, '1000']);
  assert.equal(staffRes.body.data.medical_record_id, '5');
  assert.equal(staffRes.body.data.requests.length, 1);
  assert.equal(staffRes.body.data.requests[0].items.length, 1);
  assert.equal(staffRes.body.data.results.length, 1);

  assert.equal((await call('GET', '/lab-results/5', undefined, 'patient')).status, 200);
  assert.deepEqual(pair(await call('GET', '/lab-results/5', undefined, 'other')), [403, pc('3106')]);

  const missing = await serve(t, setup({ record: null }).app);
  assert.deepEqual(pair(await missing('GET', '/lab-results/99')), [404, pc('4001')]);

  const catalog = await call('GET', '/lab-requests/catalog?scope=MAN');
  assert.deepEqual([catalog.status, catalog.body.code], [200, '1000']);
  assert.equal(catalog.body.data.items[0].code, 'CRP');

  const customCatalog = await call('GET', '/lab-requests/catalog?scope=TUY_CHINH');
  assert.deepEqual([customCatalog.status, customCatalog.body.code], [200, '1000']);
  assert.equal(customCatalog.body.data.items[0].code, 'CRP');
});

test('cancel request, cancel item, and link result call DB functions and map errors', async (t) => {
  const ok = setup();
  const call = await serve(t, ok.app);
  assert.deepEqual((await call('PATCH', '/lab-requests/12/cancel', { reason: 'Chi dinh nham' })).body.data, { lab_request_id: '12', status: 'HUY' });
  assert.deepEqual((await call('PATCH', '/lab-requests/12/items/CRP/cancel')).body.data, { lab_request_id: '12', code: 'CRP', status: 'HUY' });
  assert.deepEqual((await call('POST', '/lab-requests/12/link-result', { result_id: '50', items: ['CRP'] })).body.data, { lab_request_id: '12', result_id: '50', linked_items: 2 });

  const notFound = await serve(t, setup({ labReq: null }).app);
  assert.deepEqual(pair(await notFound('PATCH', '/lab-requests/12/cancel', {})), [404, pc('8103')]);

  const unassigned = await serve(t, setup({ mine: false }).app);
  assert.deepEqual(pair(await unassigned('PATCH', '/lab-requests/12/cancel', {})), [403, pc('3105')]);

  // Regression: lab02 SQL uses real ketquacanlamsang columns and catalog scope=CA_HAI binds matching param count
  const { app: sqlApp, calls: sqlCalls } = setup();
  const callSql = await serve(t, sqlApp);
  await callSql('GET', '/lab-results/5');
  const kqQuery = sqlCalls.find((c) => c.sql?.includes('FROM public.ketquacanlamsang k'));
  assert.doesNotMatch(kqQuery.sql, /k\.ghi_chu/);
  assert.match(kqQuery.sql, /k\.can_lam_sang_khac_ghi_chu/);

  await callSql('GET', '/lab-requests/catalog?scope=CA_HAI');
  const catQuery = sqlCalls.findLast((c) => c.sql?.includes('FROM public.danhmuccanlamsang'));
  const placeholders = (catQuery.sql.match(/\$\d+/g) || []).length;
  assert.equal(catQuery.values.length, placeholders);

  // Regression: lab mutations lock hosobenhan, block completed records, and block cross-record result linking
  assert.ok(ok.calls.some((c) => c.sql?.includes('FOR UPDATE OF h')));
  const completed = await serve(t, setup({ record: { id: '5', patient_id: '3', kind: 'MAN', status: 'completed' } }).app);
  assert.deepEqual(pair(await completed('PATCH', '/lab-requests/12/cancel', {})), [409, pc('4003')]);
  const wrongResult = await serve(t, setup({ resultRecordMatch: false }).app);
  assert.deepEqual(pair(await wrongResult('POST', '/lab-requests/12/link-result', { result_id: '999' })), [400, pc('2003')]);
});

test('S1-11: GET /lab-results/:record_id enforces doctor assignment (3105) for staff while preserving dual-identity own access', async (t) => {
  const unassigned = await serve(t, setup({ mine: false }).app);
  assert.deepEqual(pair(await unassigned('GET', '/lab-results/5', undefined, 'staff')), [403, pc('3105')]);
  assert.equal((await unassigned('GET', '/lab-results/5', undefined, 'dual')).status, 200);
});

test('S3-#14: POST /lab-requests/:id/link-result skips patient notification when linked === 0', async () => {
  const { createSheetLabService } = require('../src/modules/clinical/sheet-labs.service');
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('FROM public.chidinhcanlamsang')) return { rows: [{ id: '12', record_id: '5', visit_id: '9', doctor_id: '7', patient_id: '3', status: 'CHO_KET_QUA' }] };
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '5', patient_id: '3', status: 'in_progress' }] };
      if (sql.includes('FROM public.phienkham')) return { rows: [{ id: '9', '?column?': 1 }] };
      if (sql.includes('FROM public.ketquacanlamsang')) return { rows: [{ id: '99', visit_id: '9', record_id: '5' }] };
      if (sql.includes('UPDATE public.chitietchidinhcanlamsang')) return { rowCount: 0, rows: [] };
      if (sql.includes('FROM public.taikhoan')) return { rows: [{ ma_tai_khoan: '30' }] };
      return { rows: [] };
    },
    release() {},
  };
  const svc = createSheetLabService({ async connect() { return client; } });
  const res = await svc.linkResult({ account_id: '2', staff_id: '7', person_id: '7', role_name: 'bac_si' }, '12', { result_id: '99' });
  assert.equal(res.linked_items, 0);
  assert.equal(calls.some((c) => c.sql.includes('INSERT INTO public.thongbao')), false);
});

test('Bug #15: cross-doctor cancel/link on another doctor lab request rejects 403/3105 and cross-visit linkResult rejects 400/2003', async (t) => {
  // Doctor B (staff_id='8') is assigned to Visit V2 on record 5 (mine=true),
  // while lab request 12 belongs to Doctor A (doctor_id='2') on Visit V1 (visit_id='9').
  const crossDoc = setup({ mine: true, visit: null });
  const callCrossDoc = await serve(t, crossDoc.app);
  assert.deepEqual(pair(await callCrossDoc('PATCH', '/lab-requests/12/cancel', { reason: 'Cross cancel' }, 'doctor-b')), [403, pc('3105')]);
  assert.deepEqual(pair(await callCrossDoc('PATCH', '/lab-requests/12/items/CRP/cancel', undefined, 'doctor-b')), [403, pc('3105')]);
  assert.deepEqual(pair(await callCrossDoc('POST', '/lab-requests/12/link-result', { result_id: '50', items: ['CRP'] }, 'doctor-b')), [403, pc('3105')]);
  assert.equal(crossDoc.calls.some((c) => c.sql?.includes('fn_huy_chi_dinh') || c.sql?.includes('fn_huy_muc_chi_dinh') || c.sql?.includes('fn_ghi_ket_qua_chi_dinh')), false);

  // Even if doctor_id matched, missing visit ownership for existing.visit_id rejects 403/3105
  const wrongVisitOwner = setup({ mine: true, visit: null });
  const callWrongVisitOwner = await serve(t, wrongVisitOwner.app);
  assert.deepEqual(pair(await callWrongVisitOwner('PATCH', '/lab-requests/12/cancel', { reason: 'Wrong visit' })), [403, pc('3105')]);

  // Doctor A (staff_id='2') owns request 12 (visit_id='9'), tries to link result from Visit V2 (visit_id='10') on same record 5
  const crossVisitResult = setup({ mine: true, visit: { id: '9' }, resultVisitId: '10' });
  const callCrossVisit = await serve(t, crossVisitResult.app);
  assert.deepEqual(pair(await callCrossVisit('POST', '/lab-requests/12/link-result', { result_id: '50', items: ['CRP'] })), [400, pc('2003')]);
  assert.equal(crossVisitResult.calls.some((c) => c.sql?.includes('fn_ghi_ket_qua_chi_dinh')), false);
});
