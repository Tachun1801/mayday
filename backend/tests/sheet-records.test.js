const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetRecordRouters } = require('../src/modules/clinical/sheet-records.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool only: no test here touches a real database.
function setup({ lockRow = { id: '5', patient_id: '3', kind: 'MAN', status: 'draft', has_visit: false }, mine = true, fail = null,
  detail = { medical_record_id: '5', patient_id: '3', assigned_doctor_id: null, status: 'pending', record_type: 'MAN', patient_name: 'A', instructions: null, created_at: null } } = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (fail && sql.startsWith(fail.prefix)) throw Object.assign(new Error('synthetic private SQL'), { code: fail.code });
    if (sql.includes('FROM public.phienkham v WHERE v.ma_ho_so = $1 LIMIT 1')) return { rows: lockRow?.has_visit ? [{}] : [] };
    if (sql.includes('FOR UPDATE OF h')) return { rows: lockRow ? [lockRow] : [] };
    if (sql.startsWith('SELECT 1 FROM public.phienkham WHERE ma_ho_so')) return { rows: mine ? [{}] : [] };
    if (sql.includes('JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so')) return { rows: mine ? [{}] : [] };
    if (sql.includes('AS medical_record_id')) return { rows: detail ? [detail] : [] };
    if (sql.includes('FROM public.benhnhan WHERE ma_benh_nhan = $1')) return { rows: [{ id: String(values[0]) }] };
    if (sql.includes('FROM public.vaitro')) return { rows: [{ id: '4' }] };
    if (sql.includes('FROM public.nhanvien')) return { rows: [{ branch_id: '1' }] };
    if (/^INSERT INTO public\.phienkham\s/.test(sql)) return { rows: [{ visit_id: '9' }] };
    if (sql.startsWith('INSERT INTO public.hosobenhan')) return { rows: [{ id: '5', patient_id: String(values?.[0] ?? '3'), kind: values?.[1] ?? 'MAN', status: 'draft' }] };
    if (sql.includes('fn_huy_ho_so')) return { rows: [{ cancelled: lockRow?.status !== 'cancelled' }] };
    return { rows: [], rowCount: 1 };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'patient' ? { patient_id: '3', person_id: '3', account_id: '30' }
      : who === 'other' ? { patient_id: '4', person_id: '4', account_id: '40' }
        : who === 'dual' ? { staff_id: '2', patient_id: '3', person_id: '2', account_id: '20', role_name: 'bac_si' }
          : who === 'dual-self' ? { staff_id: '7', patient_id: '7', person_id: '7', account_id: '70', role_name: 'bac_si' }
            : { staff_id: '2', person_id: '2', account_id: '20', role_name: 'bac_si' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const routers = createSheetRecordRouters({ pool, authenticate, authorize, patientSignupRoleId: '4' });
  const app = express(); app.use(express.json());
  app.use('/doctor/patients', routers.patients); app.use('/medical_records', routers.records); app.use(errorHandler);
  return { app, calls };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, who) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(who ? { 'x-who': who } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (response) => ({ status: response.status, body: await response.json() }));
}
const pair = (r) => [r.status, r.body.code];

test('staff-only routes reject patient callers; reads allow own data only (3106)', async (t) => {
  const { app } = setup();
  const call = await serve(t, app);
  for (const [method, path] of [['GET', '/doctor/patients/search'], ['GET', '/medical_records/all'], ['POST', '/medical_records/5/accept'], ['PUT', '/medical_records/5'], ['DELETE', '/medical_records/5']]) {
    assert.deepEqual(pair(await call(method, path, method === 'PUT' ? { status: 'completed' } : undefined, 'patient')), [403, pc('3101')], `${method} ${path}`);
  }
  assert.equal((await call('GET', '/medical_records/5', undefined, 'patient')).status, 200);
  assert.deepEqual(pair(await call('GET', '/medical_records/5', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await call('GET', '/medical_records/5/summary', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await call('GET', '/medical_records/patients/3/history', undefined, 'other')), [403, pc('3106')]);
  assert.equal((await call('GET', '/medical_records/patients/3/history', undefined, 'patient')).status, 200);
  assert.equal((await call('GET', '/medical_records/patients/3/history', undefined, 'staff')).status, 200);
  assert.deepEqual(pair(await call('GET', '/medical_records/abc')), [400, pc('2003')]);
});

test('missing records are 404/4001; detail exposes the mapped shape', async (t) => {
  const missing = await serve(t, setup({ detail: null }).app);
  assert.deepEqual(pair(await missing('GET', '/medical_records/9')), [404, pc('4001')]);
  const found = await serve(t, setup().app);
  const { body } = await found('GET', '/medical_records/5');
  assert.deepEqual(Object.keys(body.data), ['medical_record_id', 'patient_id', 'assigned_doctor_id', 'record_type', 'status', 'instructions', 'created_at', 'thoi_diem_kham_lan_dau', 'ngay_kham_lan_dau']);
  assert.equal(body.data.thoi_diem_kham_lan_dau, null);
  assert.equal(body.data.ngay_kham_lan_dau, null);
  assert.equal(body.data.status, 'pending');
});

test('list validates the status filter, hides cancelled by default, and allows explicit status=cancelled', async (t) => {
  const { app, calls } = setup({ detail: null });
  const call = await serve(t, app);
  assert.deepEqual(pair(await call('GET', '/medical_records/all?status=bogus')), [400, pc('4009')]);
  assert.equal((await call('GET', '/medical_records/all')).status, 200);
  const defaultList = calls.findLast((c) => c.sql?.includes('SELECT r.* FROM'));
  assert.match(defaultList.sql, /r\.status <> 'cancelled'/);
  assert.equal((await call('GET', '/medical_records/all?status=cancelled')).status, 200);
  const cancelledList = calls.findLast((c) => c.sql?.includes('SELECT r.* FROM'));
  assert.doesNotMatch(cancelledList.sql, /r\.status <> 'cancelled'/);
  assert.equal((await call('GET', '/medical_records/patients/3/history')).status, 200);
  const historyQuery = calls.findLast((c) => c.sql?.includes('SELECT r.* FROM'));
  assert.match(historyQuery.sql, /r\.status <> 'cancelled'/);
  assert.equal((await call('GET', '/medical_records/all?status=pending&patient_id=3')).status, 200);
  assert.deepEqual(pair(await call('GET', '/doctor/patients/search?gender=zzz')), [400, pc('2003')]);
  assert.deepEqual(pair(await call('GET', '/doctor/patients/search?min_year=2000&max_year=1990')), [400, pc('2003')]);
  assert.deepEqual(pair(await call('GET', '/doctor/patients/search?min_year=abc')), [400, pc('2003')]);
  assert.deepEqual(pair(await call('GET', '/doctor/patients/search?min_year=0000')), [400, pc('2003')]);
  assert.equal((await call('GET', '/doctor/patients/search?keyword=09&min_year=1990')).status, 200);
  const minOnly = calls.findLast((c) => c.sql?.includes('FROM public.benhnhan p JOIN public.nguoi n'));
  assert.match(minOnly.sql, /n\.ngay_sinh >= make_date\(\$\d+::int, 1, 1\)/);
  // F17: search rows carry `patient_id` (same value as user_id) so clients use one id for POST /medical_records.
  assert.match(minOnly.sql, /n\.ma_nguoi::text AS patient_id/);
  assert.doesNotMatch(minOnly.sql, /n\.ngay_sinh < make_date/);
});

test('POST /medical_records validates required template_id (2001 -> 1002)', async (t) => {
  const call = await serve(t, setup().app);
  assert.deepEqual(pair(await call('POST', '/medical_records', {})), [400, pc('2001')]);
});

test('accept: pending only, one winner, completed/cancelled and already-accepted use 4004/4005', async (t) => {
  const ok = setup();
  const call = await serve(t, ok.app);
  const accepted = await call('POST', '/medical_records/5/accept');
  assert.deepEqual([accepted.status, accepted.body.data], [200, { medical_record_id: '5', assigned_doctor_id: '2', status: 'in_progress' }]);
  assert.ok(ok.calls.some(({ sql }) => /^INSERT INTO public\.phienkham\s/.test(sql ?? '')));
  assert.ok(ok.calls.some(({ sql }) => sql?.includes("SET trang_thai = 'in_progress'")));
  for (const [row, expected] of [[{ status: 'completed' }, [409, pc('4004')]], [{ status: 'cancelled' }, [409, pc('4004')]], [{ status: 'pending', has_visit: false }, [409, pc('4004')]], [{ status: 'in_progress' }, [409, pc('4005')]], [{ status: 'draft', has_visit: true }, [409, pc('4005')]]]) {
    const other = await serve(t, setup({ lockRow: { id: '5', patient_id: '3', kind: 'MAN', has_visit: false, ...row } }).app);
    assert.deepEqual(pair(await other('POST', '/medical_records/5/accept')), expected, JSON.stringify(row));
  }
  const gone = await serve(t, setup({ lockRow: null }).app);
  assert.deepEqual(pair(await gone('POST', '/medical_records/5/accept')), [404, pc('4001')]);
  // Same 409/1010, but the message says whether the caller already holds the record.
  const heldRow = { id: '5', patient_id: '3', kind: 'MAN', status: 'in_progress', has_visit: true };
  const mineRes = await (await serve(t, setup({ lockRow: heldRow, mine: true }).app))('POST', '/medical_records/5/accept');
  const otherRes = await (await serve(t, setup({ lockRow: heldRow, mine: false }).app))('POST', '/medical_records/5/accept');
  assert.deepEqual([mineRes.status, mineRes.body.code, mineRes.body.message], [409, pc('4005'), 'Medical record already accepted by you']);
  assert.deepEqual([otherRes.status, otherRes.body.message], [409, 'Medical record already accepted by another doctor']);
});

test('finalize: only the assigned doctor (3105), status required, completed records locked (4003)', async (t) => {
  const inProgress = { id: '5', patient_id: '3', kind: 'MAN', status: 'in_progress', has_visit: true };
  const good = setup({ lockRow: inProgress });
  const call = await serve(t, good.app);
  assert.deepEqual(pair(await call('PUT', '/medical_records/5', {})), [400, pc('2001')]);
  assert.deepEqual(pair(await call('PUT', '/medical_records/5', { status: 'draft' })), [400, pc('4009')]);
  assert.deepEqual(pair(await call('PUT', '/medical_records/5', { status: 'completed', extra: 1 })), [400, pc('2003')]);
  assert.equal((await call('PUT', '/medical_records/5', { status: 'completed', instructions: 'Uong thuoc' })).status, 200);
  assert.ok(good.calls.some(({ sql, values }) => sql?.startsWith('UPDATE public.phienkham SET dan_do') && values[2] === 'Uong thuoc'));
  const stranger = await serve(t, setup({ lockRow: inProgress, mine: false }).app);
  assert.deepEqual(pair(await stranger('PUT', '/medical_records/5', { status: 'completed' })), [403, pc('3105')]);
  const done = await serve(t, setup({ lockRow: { ...inProgress, status: 'completed' } }).app);
  assert.deepEqual(pair(await done('PUT', '/medical_records/5', { status: 'completed' })), [409, pc('4003')]);
});

test('PATCH status only cancels; owner may cancel a pending record, others get 3106', async (t) => {
  const pending = { id: '5', patient_id: '3', kind: 'MAN', status: 'draft', has_visit: false };
  const call = await serve(t, setup({ lockRow: pending }).app);
  assert.deepEqual(pair(await call('PATCH', '/medical_records/5/status', { status: 'completed' }, 'patient')), [400, pc('4009')]);
  assert.equal((await call('PATCH', '/medical_records/5/status', { status: 'cancelled' }, 'patient')).status, 200);
  const dualOwn = await serve(t, setup({ lockRow: pending, mine: false }).app);
  assert.equal((await dualOwn('PATCH', '/medical_records/5/status', { status: 'cancelled' }, 'dual')).status, 200);
  assert.deepEqual(pair(await call('PATCH', '/medical_records/5/status', { status: 'cancelled' }, 'other')), [403, pc('3106')]);
  const taken = await serve(t, setup({ lockRow: { ...pending, status: 'in_progress', has_visit: true } }).app);
  assert.deepEqual(pair(await taken('PATCH', '/medical_records/5/status', { status: 'cancelled' }, 'patient')), [403, pc('3101')]);
  const cancelled = await serve(t, setup({ lockRow: { ...pending, status: 'cancelled' } }).app);
  assert.deepEqual(pair(await cancelled('PATCH', '/medical_records/5/status', { status: 'cancelled' }, 'patient')), [409, pc('4009')]);
});

test('delete is admin-only soft-cancel via fn_huy_ho_so with actor and optional reason', async (t) => {
  const plain = setup();
  const call = await serve(t, plain.app);
  assert.deepEqual((await call('DELETE', '/medical_records/5', { reason: 'Tao nham ho so' })).body, { code: pc('1000'), message: 'OK', data: {} });
  assert.equal(plain.calls.some(({ sql }) => sql?.startsWith('DELETE')), false);
  const cancelCall = plain.calls.find(({ sql }) => sql?.includes('fn_huy_ho_so'));
  assert.ok(cancelCall);
  assert.deepEqual(cancelCall.values, ['5', '2', 'Tao nham ho so']);
  assert.ok(plain.calls.some((entry) => entry.authorize === 'accounts.write'));
  const already = await serve(t, setup({ lockRow: { id: '5', patient_id: '3', kind: 'MAN', status: 'cancelled', has_visit: false } }).app);
  assert.deepEqual(pair(await already('DELETE', '/medical_records/5')), [409, pc('4009')]);
  const closed = await serve(t, setup({ lockRow: { id: '5', patient_id: '3', kind: 'MAN', status: 'completed', has_visit: true } }).app);
  assert.deepEqual(pair(await closed('DELETE', '/medical_records/5')), [409, pc('4009')]);
  assert.deepEqual(pair(await call('DELETE', '/medical_records/5', { unknown: 1 })), [400, pc('2003')]);
  assert.deepEqual(pair(await (await serve(t, setup({ lockRow: null }).app))('DELETE', '/medical_records/5')), [404, pc('4001')]);
});

test('create patient: validates, refuses unsupported fields, maps duplicate phone to 3006', async (t) => {
  const { app } = setup();
  const call = await serve(t, app);
  const body = { full_name: 'Walk In', phone: '0912345678', password: 'secret123' };
  assert.deepEqual(pair(await call('POST', '/doctor/patients', { phone: body.phone, password: body.password })), [400, pc('2001')]);
  assert.deepEqual(pair(await call('POST', '/doctor/patients', { ...body, work_place: 'x' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/doctor/patients', { ...body, year_of_birth: 1990 })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/doctor/patients', { ...body, role_id: 1 })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/doctor/patients', { ...body, phone: '123' })), [400, pc('2004')]);
  assert.deepEqual(pair(await call('POST', '/doctor/patients', body, 'patient')), [403, pc('3101')]);
  const dup = await serve(t, setup({ fail: { prefix: 'INSERT INTO public.nguoi', code: '23505' } }).app);
  assert.deepEqual(pair(await dup('POST', '/doctor/patients/create', body)), [409, pc('3006')]);
});

test('sheet-records mappers preserve patient_name and instructions on listShape while keeping fullShape contract', () => {
  const { listShape, fullShape } = require('../src/modules/clinical/sheet-records.mapper');
  const row = {
    medical_record_id: '216',
    patient_id: '594',
    patient_name: 'BN E2E Browser',
    assigned_doctor_id: '61',
    record_type: 'MAN',
    status: 'completed',
    instructions: 'Tái khám đúng hẹn',
    created_at: '2026-12-18T12:00:00.000Z',
  };
  assert.equal(listShape(row).patient_name, 'BN E2E Browser');
  assert.equal(listShape(row).instructions, 'Tái khám đúng hẹn');
  assert.equal(fullShape(row).instructions, 'Tái khám đúng hẹn');
});

test('S1-09: staff reads on sheet-records enforce recordScope (3105 when unassigned), preserve dual-identity own access, and scope list/search SQL by ma_bac_si', async (t) => {
  const unassigned = setup({ mine: false });
  const callUnassigned = await serve(t, unassigned.app);
  assert.deepEqual(pair(await callUnassigned('GET', '/medical_records/5', undefined, 'staff')), [403, pc('3105')]);
  assert.deepEqual(pair(await callUnassigned('GET', '/medical_records/5/summary', undefined, 'staff')), [403, pc('3105')]);
  assert.deepEqual(pair(await callUnassigned('GET', '/medical_records/patients/3/history', undefined, 'staff')), [403, pc('3105')]);

  // Dual-identity user (staff_id='2', patient_id='3') can still read their own record and history even when not assigned doctor
  assert.equal((await callUnassigned('GET', '/medical_records/5', undefined, 'dual')).status, 200);
  assert.equal((await callUnassigned('GET', '/medical_records/patients/3/history', undefined, 'dual')).status, 200);

  // List & patient search SQL must scope to caller staff_id via phienkham.ma_bac_si
  const assigned = setup({ mine: true });
  const callAssigned = await serve(t, assigned.app);
  assert.equal((await callAssigned('GET', '/medical_records/all', undefined, 'staff')).status, 200);
  const listSql = assigned.calls.findLast((c) => c.sql?.includes('SELECT r.* FROM'));
  assert.match(listSql.sql, /phienkham[\s\S]*ma_bac_si\s*=\s*\$\d+/);
  assert.ok(listSql.values.includes('2'));

  assert.equal((await callAssigned('GET', '/doctor/patients/search?keyword=09', undefined, 'staff')).status, 200);
  const searchSql = assigned.calls.findLast((c) => c.sql?.includes('FROM public.benhnhan p JOIN public.nguoi n'));
  assert.match(searchSql.sql, /phienkham[\s\S]*ma_bac_si\s*=\s*\$\d+/);
  assert.ok(searchSql.values.includes('2'));

  assert.equal((await callAssigned('GET', '/medical_records/patients/3/history', undefined, 'staff')).status, 200);
  const histSql = assigned.calls.findLast((c) => c.sql?.includes('SELECT r.* FROM'));
  assert.match(histSql.sql, /phienkham[\s\S]*ma_bac_si\s*=\s*\$\d+/);
});

test('S3-#6: POST /medical_records rejects RIENG_TU custom template owned by another doctor at service layer', async () => {
  const { createSheetRecordService } = require('../src/modules/clinical/sheet-records.service');
  const client = {
    async query(sql) {
      if (sql.includes('FROM public.benhnhan')) return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM public.hosobenhan h JOIN public.phienkham pk')) return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM public.maubieu')) {
        return { rows: [{ id: '50', code: 'PRIVATE_DOC1', type: 'BENH_AN', name: 'Private', status: 'DANG_DUNG', visibility: 'RIENG_TU', created_by: '7' }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const svc = createSheetRecordService({ pool: { async connect() { return client; } } });
  await assert.rejects(
    svc.createRecord({ account_id: '2', staff_id: '8', person_id: '8', role_name: 'bac_si', permissions: ['manage_medical_records'] }, { patient_id: '3', template_id: '50' }),
    { status: 403, code: '3103' },
  );

  // S2-16: PUT /medical_records/:id cannot jump unaccepted draft (has_visit: false) -> completed (409/4009)
  const draftClient = {
    async query(sql) {
      if (sql.includes('FOR UPDATE OF h')) return { rows: [{ id: '5', patient_id: '3', status: 'draft' }] };
      if (sql.includes('FROM public.phienkham v WHERE v.ma_ho_so = $1 LIMIT 1')) return { rows: [] };
      if (sql.includes('FROM public.phienkham')) return { rows: [{ '?column?': 1 }] };
      return { rows: [] };
    },
    release() {},
  };
  const closeSvc = createSheetRecordService({ pool: { async connect() { return draftClient; } } });
  await assert.rejects(
    closeSvc.close(
      { account_id: '2', staff_id: '7', person_id: '7', role_name: 'bac_si' },
      '5',
      { status: 'completed' },
      { fields: ['status', 'instructions', 'reason'], statuses: ['completed', 'cancelled'] },
    ),
    { status: 409, code: '4009' },
  );
});

test('Bug #5: dual-identity bac_si cannot self-create/assign via patient_id (403/3101, zero DB writes), but omitting patient_id still creates unassigned draft', async (t) => {
  const detail = {
    medical_record_id: '5',
    patient_id: '7',
    assigned_doctor_id: null,
    status: 'pending',
    record_type: 'CAP',
    patient_name: 'Doc Self',
    instructions: null,
    created_at: null,
  };
  const blocked = setup({ detail });
  const callBlocked = await serve(t, blocked.app);
  const resBlocked = await callBlocked('POST', '/medical_records', { patient_id: '7', template_id: 'CAP' }, 'dual-self');
  assert.deepEqual(pair(resBlocked), [403, pc('3101')]);
  assert.equal(blocked.calls.some((c) => typeof c.sql === 'string'), false);

  const selfDraft = setup({ detail });
  const callSelfDraft = await serve(t, selfDraft.app);
  const resDraft = await callSelfDraft('POST', '/medical_records', { template_id: 'CAP' }, 'dual-self');
  assert.equal(resDraft.status, 201);
  assert.equal(resDraft.body.data.visit_id, undefined);
  assert.equal(resDraft.body.data.assigned_doctor_id, null);
  assert.ok(selfDraft.calls.some((c) => c.sql?.startsWith('INSERT INTO public.hosobenhan') && c.values[0] === '7'));
  assert.equal(selfDraft.calls.some((c) => /^INSERT INTO public\.phienkham\s/.test(c.sql ?? '')), false);
});

test('Bug #16: PUT /medical_records/:id allows completing draft+has_visit records and still rejects draft without visit (409/4009)', async (t) => {
  const intakeDraft = setup({
    lockRow: { id: '5', patient_id: '3', kind: 'MAN', status: 'draft', has_visit: true },
    mine: true,
    detail: {
      medical_record_id: '5',
      patient_id: '3',
      assigned_doctor_id: '2',
      status: 'completed',
      record_type: 'MAN',
      patient_name: 'A',
      instructions: null,
      created_at: null,
    },
  });
  const callIntake = await serve(t, intakeDraft.app);
  const okRes = await callIntake('PUT', '/medical_records/5', { status: 'completed' });
  assert.equal(okRes.status, 200);
  assert.ok(intakeDraft.calls.some((c) => c.sql?.startsWith('UPDATE public.hosobenhan SET trang_thai = $2') && c.values[1] === 'completed'));

  const unacceptedDraft = setup({
    lockRow: { id: '5', patient_id: '3', kind: 'MAN', status: 'draft', has_visit: false },
    mine: true,
  });
  const callUnaccepted = await serve(t, unacceptedDraft.app);
  assert.deepEqual(pair(await callUnaccepted('PUT', '/medical_records/5', { status: 'completed' })), [409, pc('4009')]);
});
