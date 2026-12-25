const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetUasRouter } = require('../src/modules/clinical/sheet-uas.routes');
const { scoreDate } = require('../src/modules/clinical/uas.service');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool only: no test here touches a real database.
function setup({ eligible = [], owner = { patient_id: '3', kind: 'MAN', status: 'in_progress' }, record = { status: 'in_progress' }, fail = null, history = [], assigned = true } = {}) {
  const calls = [];
  const stored = { patient_id: '3', medical_record_id: '7', score_date: scoreDate(), diem_ngua_iss: 2, diem_san_phu_hss: 1, diem_uas_ngay: 3, updated_at: new Date('2026-12-07T01:00:00Z') };
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (fail && sql.includes(fail.match)) throw Object.assign(new Error('synthetic private SQL'), { code: fail.code });
    if (sql.includes("h.loai_benh_an = 'MAN' AND h.trang_thai IN")) return { rows: eligible };
    if (sql.includes('h.ma_benh_nhan::text AS patient_id, h.loai_benh_an AS kind')) return { rows: owner ? [owner] : [] };
    if (sql.includes('JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so')) return { rows: assigned ? [{}] : [] };
    if (sql.includes('FOR UPDATE OF h')) return { rows: record ? [record] : [] };
    if (sql.startsWith('INSERT INTO public.nhatkyuashangngay')) return { rows: [{ id: '55' }] };
    if (sql.includes('WHERE ma_nhat_ky_uas = $1')) return { rows: [stored] };
    if (sql.includes('ngay_cham_diem >= $2::date')) return { rows: history };
    if (sql.includes('WHERE ma_benh_nhan = $1')) return { rows: history };
    return { rows: [], rowCount: 1 };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'patient' ? { patient_id: '3' }
      : who === 'other' ? { patient_id: '4' }
        : who === 'dual' ? { staff_id: '2', patient_id: '3' }
          : { staff_id: '2' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const app = express(); app.use(express.json());
  app.use('/uas7-scores', createSheetUasRouter({ pool, authenticate, authorize })); app.use(errorHandler);
  return { app, calls };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, who = 'patient') => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'x-who': who }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (response) => ({ status: response.status, body: await response.json() }));
}
const pair = (r) => [r.status, r.body.code];
const good = () => ({ medical_record_id: '7', score_date: scoreDate(), iss7: '2', hss7: '1' });

test('uas701 eligibility returns string booleans and the active chronic record id', async (t) => {
  const yes = setup({ eligible: [{ id: '7' }] });
  const r1 = await (await serve(t, yes.app))('GET', '/uas7-scores/eligibility');
  assert.deepEqual([r1.status, r1.body], [200, { code: pc('1000'), message: 'OK', data: { eligible: 'true', medical_record_id: '7' } }]);
  assert.deepEqual(yes.calls.find((c) => c.values).values, ['3']);
  assert.match(yes.calls.find((c) => c.sql).sql, /loai_benh_an = 'MAN' AND h\.trang_thai IN \('draft', 'in_progress'\)/);
  const no = await (await serve(t, setup().app))('GET', '/uas7-scores/eligibility');
  assert.deepEqual(no.body.data, { eligible: 'false' });
  assert.deepEqual(pair(await (await serve(t, setup().app))('GET', '/uas7-scores/eligibility', undefined, 'staff')), [403, pc('3104')]);
});

test('uas702 stores iss7 as diem_ngua_iss and hss7 as diem_san_phu_hss and returns string fields', async (t) => {
  const { app, calls } = setup();
  const r = await (await serve(t, app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(r), [201, pc('1000')]);
  assert.deepEqual(r.body.data, [{ patient_id: '3', medical_record_id: '7', score_date: scoreDate(), iss7: '2', hss7: '1', daily_score: '3', updated_at: '2026-12-07T01:00:00.000Z' }]);
  const insert = calls.find((c) => c.sql?.startsWith('INSERT INTO public.nhatkyuashangngay'));
  assert.match(insert.sql, /diem_san_phu_hss, diem_ngua_iss\)/);
  assert.deepEqual(insert.values, ['7', '3', scoreDate(), 1, 2]);
  assert.ok(calls.some((c) => c.authorize === 'uas.write'));
});

test('uas702 validation: 5005 date, 5003 iss7, 5004 hss7, 2001 missing, 2003 note/date/unknown field', async (t) => {
  const call = await serve(t, setup().app);
  const post = (patch, drop = []) => { const body = { ...good(), ...patch }; for (const key of drop) delete body[key]; return call('POST', '/uas7-scores', body); };
  assert.deepEqual(pair(await post({}, ['score_date'])), [400, pc('5005')]);
  assert.deepEqual(pair(await post({ iss7: '4' })), [400, pc('5003')]);
  assert.deepEqual(pair(await post({ iss7: '-1' })), [400, pc('5003')]);
  assert.deepEqual(pair(await post({ hss7: '9' })), [400, pc('5004')]);
  assert.deepEqual(pair(await post({ hss7: 'abc' })), [400, pc('5004')]);
  assert.deepEqual(pair(await post({}, ['hss7'])), [400, pc('2001')]);
  assert.deepEqual(pair(await post({}, ['medical_record_id'])), [400, pc('2001')]);
  assert.deepEqual(pair(await post({ note: 'x' })), [400, pc('2003')]);
  assert.deepEqual(pair(await post({ extra: 1 })), [400, pc('2003')]);
  assert.deepEqual(pair(await post({ score_date: '2020-01-01' })), [400, pc('2003')]);
  assert.deepEqual(pair(await post({ score_date: '2026-02-30' })), [400, pc('2003')]);
  assert.deepEqual(pair(await post({ medical_record_id: 'abc' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/uas7-scores', good(), 'staff')), [403, pc('3104')]);
});

test('uas702 record and duplicate rules: 4001, 3106, 5001, 5002', async (t) => {
  const missing = await (await serve(t, setup({ owner: null }).app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(missing), [404, pc('4001')]);
  const raced = await (await serve(t, setup({ record: null }).app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(raced), [404, pc('4001')]);
  const foreign = await (await serve(t, setup({ owner: { patient_id: '4', kind: 'MAN', status: 'in_progress' } }).app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(foreign), [403, pc('3106')]);
  const acute = await (await serve(t, setup({ owner: { patient_id: '3', kind: 'CAP', status: 'draft' } }).app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(acute), [409, pc('5001')]);
  const done = await (await serve(t, setup({ record: { status: 'completed' } }).app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(done), [409, pc('5001')]);
  const dup = await (await serve(t, setup({ fail: { match: 'INSERT INTO public.nhatkyuashangngay', code: '23505' } }).app))('POST', '/uas7-scores', good());
  assert.deepEqual(pair(dup), [409, pc('5002')]);
});

test('uas704 history: staff any patient, patient own only (3106), newest first, empty when none', async (t) => {
  const rows = [{ patient_id: '3', medical_record_id: '7', score_date: '2026-12-07', diem_ngua_iss: 3, diem_san_phu_hss: 0, diem_uas_ngay: 3, updated_at: null }];
  const { app, calls } = setup({ history: rows });
  const call = await serve(t, app);
  const own = await call('GET', '/uas7-scores/patient/3');
  assert.deepEqual([own.status, own.body.data], [200, [{ patient_id: '3', medical_record_id: '7', score_date: '2026-12-07', iss7: '3', hss7: '0', daily_score: '3', updated_at: null }]]);
  assert.match(calls.find((c) => c.sql?.includes('WHERE ma_benh_nhan = $1')).sql, /ORDER BY ngay_cham_diem DESC/);
  assert.equal((await call('GET', '/uas7-scores/patient/3', undefined, 'staff')).status, 200);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/patient/3', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/patient/abc')), [400, pc('2003')]);
  const none = await (await serve(t, setup().app))('GET', '/uas7-scores/patient/9', undefined, 'staff');
  assert.deepEqual([none.status, none.body.data], [200, []]);
});

test('week/:patient_id sums 7-day UAS7 scores, classifies severity, handles start_date and access', async (t) => {
  const cases = [
    [[], '0', 'Không có', '0'],
    [[{ diem_uas_ngay: 3 }, { diem_uas_ngay: 2 }], '5', 'Rất nhẹ', '2'],
    [[{ diem_uas_ngay: 6 }, { diem_uas_ngay: 6 }], '12', 'Nhẹ', '2'],
    [[{ diem_uas_ngay: 5 }, { diem_uas_ngay: 5 }, { diem_uas_ngay: 5 }, { diem_uas_ngay: 5 }], '20', 'Trung bình', '4'],
    [[{ diem_uas_ngay: 6 }, { diem_uas_ngay: 6 }, { diem_uas_ngay: 6 }, { diem_uas_ngay: 6 }, { diem_uas_ngay: 6 }], '30', 'Nặng', '5'],
  ];
  for (const [rows, weekScore, severityLabel, completedDays] of cases) {
    const { app, calls } = setup({ history: rows });
    const call = await serve(t, app);
    const r = await call('GET', '/uas7-scores/week/3?start_date=2026-12-01');
    assert.deepEqual(pair(r), [200, pc('1000')]);
    assert.deepEqual(r.body.data, { patient_id: '3', week_score: weekScore, severity_label: severityLabel, completed_days: completedDays });
    const rangeCall = calls.find((c) => c.sql?.includes('ngay_cham_diem >= $2::date'));
    assert.deepEqual(rangeCall.values, ['3', '2026-12-01', '2026-12-07']);
    assert.match(rangeCall.sql, /trang_thai_ngay = 'HOP_LE'/);
  }
  const call = await serve(t, setup().app);
  assert.equal((await call('GET', '/uas7-scores/week/3', undefined, 'staff')).status, 200);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/week/3', undefined, 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/week/3?start_date=2026-02-30')), [400, pc('2003')]);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/week/3?start_date=9999-12-30')), [400, pc('2006')]);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/week/3?extra=1')), [400, pc('2003')]);
  assert.deepEqual(pair(await call('GET', '/uas7-scores/week/abc')), [400, pc('2003')]);
});

test('S1-10: staff reads on sheet-uas enforce doctor assignment (3105), filter scores by assigned record, and allow dual-identity own access', async (t) => {
  const unassigned = setup({ assigned: false });
  const callUnassigned = await serve(t, unassigned.app);
  assert.deepEqual(pair(await callUnassigned('GET', '/uas7-scores/patient/3', undefined, 'staff')), [403, pc('3105')]);
  assert.deepEqual(pair(await callUnassigned('GET', '/uas7-scores/week/3', undefined, 'staff')), [403, pc('3105')]);

  // Dual-identity user reading own UAS7 still succeeds even when not assigned doctor
  assert.equal((await callUnassigned('GET', '/uas7-scores/patient/3', undefined, 'dual')).status, 200);
  assert.equal((await callUnassigned('GET', '/uas7-scores/week/3', undefined, 'dual')).status, 200);

  // Assigned staff query filters nhatkyuashangngay by assigned ma_ho_so_man
  const assigned = setup({ assigned: true });
  const callAssigned = await serve(t, assigned.app);
  assert.equal((await callAssigned('GET', '/uas7-scores/patient/3', undefined, 'staff')).status, 200);
  const histCall = assigned.calls.findLast((c) => c.sql?.includes('FROM public.nhatkyuashangngay'));
  assert.match(histCall.sql, /phienkham[\s\S]*ma_ho_so = u\.ma_ho_so_man[\s\S]*ma_bac_si = \$\d+/);
  assert.ok(histCall.values.includes('2'));

  assert.equal((await callAssigned('GET', '/uas7-scores/week/3?start_date=2026-12-01', undefined, 'staff')).status, 200);
  const weekCall = assigned.calls.findLast((c) => c.sql?.includes('FROM public.nhatkyuashangngay'));
  assert.match(weekCall.sql, /phienkham[\s\S]*ma_ho_so = u\.ma_ho_so_man[\s\S]*ma_bac_si = \$\d+/);
  assert.ok(weekCall.values.includes('2'));
});
