const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetPrescriptionRouter } = require('../src/modules/clinical/sheet-prescriptions.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool only: no test here touches a real database.
function setup({ record = { id: '5', status: 'in_progress' }, visit = { id: '9', doctor_id: '2' }, fail = null } = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (fail && sql.includes(fail.match)) throw Object.assign(new Error('synthetic private SQL'), { code: fail.code });
    if (sql.includes('FROM public.hosobenhan h WHERE h.ma_ho_so = $1')) return { rows: record ? [record] : [] };
    if (sql.includes('ORDER BY v.lan_kham_thu DESC')) return { rows: visit ? [visit] : [] };
    if (sql.includes('FOR UPDATE OF v')) return { rows: [{ id: '9', loai_benh_an: 'MAN', ngay_kham: '2026-12-07' }] };
    if (sql.startsWith('INSERT INTO public.donthuoc')) return { rows: [{ id: '31' }] };
    if (sql.includes('FROM public.donthuoc d JOIN')) return { rows: [{ prescription_id: '31', medical_record_id: '5', created_by: '2', note: 'n', created_at: new Date('2026-12-07T02:00:00Z') }] };
    if (sql.includes('FROM public.chitietdonthuoc WHERE')) return { rows: [{ prescription_item_id: '71', medicine_name: 'Cetirizine', dosage: '10mg', duration: '7 ngay' }] };
    return { rows: [], rowCount: 1 };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = req.get('x-who') === 'patient' ? { patient_id: '3' } : { staff_id: '2', role_name: 'bac_si' }; next(); };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const app = express(); app.use(express.json());
  app.use('/prescriptions', createSheetPrescriptionRouter({ pool, authenticate, authorize })); app.use(errorHandler);
  return { app, calls };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (body, who) => fetch(`${base}/prescriptions`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { 'x-who': who } : {}) }, body: JSON.stringify(body) })
    .then(async (response) => ({ status: response.status, body: await response.json() }));
}
const pair = (r) => [r.status, r.body.code];
const good = () => ({ medical_record_id: '5', note: 'n', items: [{ medicine_name: 'Cetirizine', dosage: '10mg', duration: '7 ngay' }] });

test('rx01 stores header + items on the doctor\'s latest visit and returns Sheet-shaped strings', async (t) => {
  const { app, calls } = setup();
  const r = await (await serve(t, app))(good());
  assert.deepEqual(pair(r), [201, pc('1000')]);
  assert.deepEqual(r.body.data, { prescription_id: '31', medical_record_id: '5', created_by: '2', note: 'n',
    items: [{ prescription_item_id: '71', medicine_name: 'Cetirizine', dosage: '10mg', duration: '7 ngay' }], created_at: '2026-12-07T02:00:00.000Z' });
  const header = calls.find((c) => c.sql?.startsWith('INSERT INTO public.donthuoc'));
  assert.deepEqual([header.values[0], header.values[1], header.values[3]], ['5', '9', 'n']);
  const item = calls.find((c) => c.sql?.includes('INSERT INTO public.chitietdonthuoc'));
  assert.deepEqual(item.values.slice(1), [null, 'Cetirizine', '10mg', '7 ngay']);
  assert.ok(calls.some((c) => c.authorize === 'records.write'));
});

test('rx01 validation: 8001/8002/2001 missing or empty, 2003 unsupported fields', async (t) => {
  const call = await serve(t, setup().app);
  const item = { medicine_name: 'A', dosage: '1', duration: '2' };
  assert.deepEqual(pair(await call({ ...good(), items: [] })), [400, pc('8001')]);
  assert.deepEqual(pair(await call({ medical_record_id: '5' })), [400, pc('8001')]);
  assert.deepEqual(pair(await call({ ...good(), medical_record_id: undefined })), [400, pc('2001')]);
  assert.deepEqual(pair(await call({ ...good(), items: [{ ...item, medicine_name: undefined }] })), [400, pc('8002')]);
  assert.deepEqual(pair(await call({ ...good(), items: [{ ...item, dosage: undefined }] })), [400, pc('2001')]);
  assert.deepEqual(pair(await call({ ...good(), items: [{ ...item, duration: '' }] })), [400, pc('2001')]);
  assert.deepEqual(pair(await call({ ...good(), items: [{ ...item, frequency: '2/day' }] })), [400, pc('2003')]);
  assert.deepEqual(pair(await call({ ...good(), items: [{ ...item, instruction: 'x' }] })), [400, pc('2003')]);
  assert.deepEqual(pair(await call({ ...good(), extra: 1 })), [400, pc('2003')]);
  assert.deepEqual(pair(await call({ ...good(), medical_record_id: 'abc' })), [400, pc('2003')]);
});

test('rx01 access rules: 3103, 4001, 3105, 4003, 4009', async (t) => {
  assert.deepEqual(pair(await (await serve(t, setup().app))(good(), 'patient')), [403, pc('3103')]);
  assert.deepEqual(pair(await (await serve(t, setup({ record: null }).app))(good())), [404, pc('4001')]);
  assert.deepEqual(pair(await (await serve(t, setup({ visit: null }).app))(good())), [403, pc('3105')]);
  assert.deepEqual(pair(await (await serve(t, setup({ record: { id: '5', status: 'completed' } }).app))(good())), [409, pc('4003')]);
  assert.deepEqual(pair(await (await serve(t, setup({ record: { id: '5', status: 'cancelled' } }).app))(good())), [409, pc('4009')]);
});
