const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetMediaRouter } = require('../src/modules/media/sheet-media.routes');
const { createMediaRouter } = require('../src/modules/media/media.routes');
const { createCapacity } = require('../src/modules/media/capacity');
const { MAX_IMAGE_BYTES } = require('../src/modules/media/media.validation');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool and fake storage only: no test here touches a real database or provider.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLzQAAAAASUVORK5CYII=', 'base64');
const publicId = 'mayday/12345678-1234-4234-8234-123456789abc';
const locator = `cloudinary://synthetic/image/authenticated/${publicId}.png`;
function setup({ status = 'in_progress', found = true, stall = null, owner = '3', visit = true } = {}) {
  const calls = [], stored = [];
  const storage = {
    newId: () => publicId,
    async upload(buffer, info) { if (stall) await stall; return { locator, format: 'png', bytes: buffer.length, mime: info.mime }; },
    async destroy() {},
  };
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (sql.startsWith('SELECT h.ma_benh_nhan::text AS patient_id')) return { rows: found ? [{ patient_id: owner, kind: 'MAN', status }] : [] };
    if (sql.includes('FROM public.phienkham WHERE ma_ho_so')) return { rows: visit ? [{}] : [] };
    if (sql.includes('FROM public.hosobenhan h')) return { rows: found ? [{ id: '21', status, loai_benh_an: 'MAN', patient_id: '11' }] : [] };
    if (sql.startsWith('INSERT INTO public.tepdinhkem')) { stored.push(values); return { rows: [{ id: '31' }] }; }
    if (sql.includes('FROM public.tepdinhkem t WHERE t.ma_tep_dinh_kem = $1')) return { rows: [{ id: '31', user_id: '30', medical_record_id: '21', file_name: stored[0]?.[2], file_type: 'png', created_at: new Date('2026-12-08T03:00:00Z') }] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = req.get('x-who') === 'staff' ? { account_id: '20', staff_id: '2' } : { account_id: req.get('x-account') ?? '30', patient_id: '3' }; next(); };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const capacity = createCapacity();
  const dependencies = { pool, mediaStorage: storage, authenticate, authorize, capacity };
  const app = express();
  app.use('/image-attachments', createSheetMediaRouter(dependencies));
  app.use('/medical-records/:id/attachments', createMediaRouter(dependencies));
  app.use(errorHandler);
  return { app, calls, stored };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}
function form({ file = PNG, type = 'image/png', name = 'a.png', fields = { medical_record_id: '21' } } = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  if (file) data.append('file', new Blob([file], { type }), name);
  return data;
}
const post = async (base, body, headers = {}) => { const r = await fetch(`${base}/image-attachments/upload`, { method: 'POST', body, headers }); return { status: r.status, body: await r.json() }; };
const pair = (r) => [r.status, r.body.code];

test('img01 stores the image through the legacy service and returns the img03-style shape without file_path', async (t) => {
  const { app, calls, stored } = setup();
  const base = await serve(t, app);
  const r = await post(base, form({ name: 'ảnh tổn thương.png', fields: { medical_record_id: '21', media_type: 'image' } }));
  assert.deepEqual(pair(r), [201, pc('1000')]);
  assert.deepEqual(r.body.data, { id: '31', medical_record_id: '21', file_url: '/api/v1/medical-records/21/attachments/31/content', file_type: 'png', created_at: '2026-12-08T03:00:00.000Z', user_id: '30', file_name: 'ảnh tổn thương.png', media_type: 'image' });
  assert.equal(JSON.stringify(r.body).includes('cloudinary'), false);
  assert.deepEqual(stored[0].slice(0, 2), ['21', '30']);
  assert.equal(stored[0][2], 'ảnh tổn thương.png');
  assert.ok(calls.some((c) => c.authorize === 'media.write'));
});

test('img01 errors: 6001, 6002, 6003, 2001, 2003 and record state', async (t) => {
  const base = await serve(t, setup().app);
  assert.deepEqual(pair(await post(base, form({ file: null }))), [400, pc('6001')]);
  assert.deepEqual(pair(await post(base, form({ type: 'image/svg+xml', file: Buffer.from('<svg/>') }))), [415, pc('6002')]);
  assert.deepEqual(pair(await post(base, form({ file: Buffer.from('not an image'), type: 'image/png' }))), [400, pc('6002')]);
  assert.deepEqual(pair(await post(base, form({ fields: { medical_record_id: '21', media_type: 'video' } }))), [400, pc('6002')]);
  assert.deepEqual(pair(await post(base, form({ file: Buffer.alloc(MAX_IMAGE_BYTES + 1) }))), [413, pc('6003')]);
  assert.deepEqual(pair(await post(base, form({ fields: {} }))), [400, pc('2001')]);
  assert.deepEqual(pair(await post(base, form({ fields: { medical_record_id: 'abc' } }))), [400, pc('2003')]);
  for (const field of ['question_id', 'category', 'description']) assert.deepEqual(pair(await post(base, form({ fields: { medical_record_id: '21', [field]: 'x' } }))), [400, pc('2003')]);
  assert.deepEqual(pair(await post(base, JSON.stringify({}), { 'Content-Type': 'application/json' })), [415, pc('6002')]);
  const data = form(); data.append('file', new Blob([PNG], { type: 'image/png' }), 'b.png');
  assert.deepEqual(pair(await post(base, data)), [400, pc('2003')]);
  assert.deepEqual(pair(await (async () => post(await serve(t, setup({ status: 'completed' }).app), form()))()), [409, pc('4003')]);
  assert.deepEqual(pair(await (async () => post(await serve(t, setup({ found: false }).app), form()))()), [404, pc('4001')]);
  assert.deepEqual(pair(await post(await serve(t, setup({ owner: '9' }).app), form())), [403, pc('3106')]);
  assert.deepEqual(pair(await post(await serve(t, setup({ visit: false }).app), form(), { 'x-who': 'staff' })), [403, pc('3105')]);
  assert.deepEqual(pair(await post(await serve(t, setup({ owner: '9' }).app), form(), { 'x-who': 'staff' })), [201, pc('1000')]);
  const query = await fetch(`${base}/image-attachments/upload?x=1`, { method: 'POST', body: form() });
  assert.equal(query.status, 400);
});

test('img01 and the legacy upload share one capacity: a second upload by the same account gets 429', async (t) => {
  let release;
  const { app } = setup({ stall: new Promise((resolve) => { release = resolve; }) });
  const base = await serve(t, app);
  const first = post(base, form());
  await new Promise((resolve) => setTimeout(resolve, 150));
  const legacy = await fetch(`${base}/medical-records/21/attachments`, { method: 'POST', body: PNG, headers: { 'Content-Type': 'image/png' } });
  assert.equal(legacy.status, 429);
  assert.equal((await post(base, form())).status, 429);
  release();
  assert.equal((await first).status, 201);
  assert.equal((await post(base, form())).status, 201);
});
