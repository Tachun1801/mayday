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
function setup({ status = 'in_progress', lockStatus = status, found = true, stall = null, owner = '3', visit = true, failUploadOn = null } = {}) {
  const calls = [], stored = [], destroyed = [];
  let uploadCount = 0;
  const storage = {
    newId: () => `${publicId}-${uploadCount + 1}`,
    async upload(buffer, info, id) {
      uploadCount += 1;
      if (stall) await stall;
      if (failUploadOn === uploadCount) throw new Error('synthetic provider upload failure');
      return { locator: `cloudinary://synthetic/image/authenticated/${id}.png`, format: 'png', bytes: buffer.length, mime: info.mime };
    },
    async destroy(id) { destroyed.push(id); },
  };
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (sql.startsWith('SELECT h.ma_benh_nhan::text AS patient_id')) return { rows: found ? [{ patient_id: owner, kind: 'MAN', status }] : [] };
    if (sql.includes('FROM public.phienkham WHERE ma_ho_so')) return { rows: visit ? [{}] : [] };
    if (sql.includes('FROM public.hosobenhan h')) {
      const effectiveStatus = sql.includes('FOR UPDATE') ? lockStatus : status;
      return { rows: found ? [{ id: '21', status: effectiveStatus, loai_benh_an: 'MAN', patient_id: owner }] : [] };
    }
    if (sql.startsWith('INSERT INTO public.tepdinhkem')) { stored.push(values); return { rows: [{ id: String(30 + stored.length) }] }; }
    if (sql.includes('FROM public.tepdinhkem t WHERE t.ma_tep_dinh_kem = $1')) {
      const idx = Math.max(0, Number(values[0]) - 31);
      return { rows: [{ id: String(values[0]), user_id: '30', medical_record_id: '21', file_name: stored[idx]?.[2], file_type: 'png', created_at: new Date('2026-12-08T03:00:00Z') }] };
    }
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'staff' ? { account_id: '20', staff_id: '2' }
      : who === 'dual' ? { account_id: '30', staff_id: '2', patient_id: '3' }
        : { account_id: req.get('x-account') ?? '30', patient_id: '3' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const capacity = createCapacity();
  const dependencies = { pool, mediaStorage: storage, authenticate, authorize, capacity };
  const app = express();
  app.use('/image-attachments', createSheetMediaRouter(dependencies));
  app.use('/medical-records/:id/attachments', createMediaRouter(dependencies));
  app.use(errorHandler);
  return { app, calls, stored, destroyed };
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
  assert.deepEqual(pair(await post(base, form({ fields: { medical_record_id: '21', question_id: 'x' } }))), [400, pc('2003')]);
  assert.deepEqual(pair(await post(base, form({ fields: { medical_record_id: '21', category: 'x'.repeat(101) } }))), [400, pc('2003')]);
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

test('upload-multiple accepts 1..10 images, returns total + data, and enforces 6004/6001/6002/6003/3106/4003', async (t) => {
  const multiPost = async (base, body, headers = {}) => {
    const r = await fetch(`${base}/image-attachments/upload-multiple`, { method: 'POST', body, headers });
    return { status: r.status, body: await r.json() };
  };
  const multiForm = ({ count = 2, file = PNG, type = 'image/png', fields = { medical_record_id: '21', user_id: '30' } } = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    for (let i = 0; i < count; i += 1) data.append('images', new Blob([file], { type }), `img-${i + 1}.png`);
    return data;
  };
  const { app, stored } = setup();
  const base = await serve(t, app);
  const ok = await multiPost(base, multiForm({ count: 2 }));
  assert.deepEqual(pair(ok), [201, pc('1000')]);
  assert.equal(ok.body.total, '2');
  assert.equal(ok.body.data.length, 2);
  assert.deepEqual(ok.body.data.map((item) => item.id), ['31', '32']);
  assert.equal(stored.length, 2);
  // Exceeding 10 images returns 400 with merged code 1008 (internal 6004).
  assert.deepEqual(pair(await multiPost(base, multiForm({ count: 11 }))), [400, pc('6004')]);
  // Missing files, oversized, bad MIME, forged user_id, unsupported field, closed record.
  assert.deepEqual(pair(await multiPost(base, multiForm({ count: 0 }))), [400, pc('6001')]);
  assert.deepEqual(pair(await multiPost(base, multiForm({ count: 1, file: Buffer.alloc(MAX_IMAGE_BYTES + 1) }))), [413, pc('6003')]);
  assert.deepEqual(pair(await multiPost(base, multiForm({ count: 1, type: 'image/svg+xml', file: Buffer.from('<svg/>') }))), [415, pc('6002')]);
  assert.deepEqual(pair(await multiPost(base, multiForm({ count: 1, fields: { medical_record_id: '21', user_id: '99' } }))), [403, pc('3106')]);
  assert.deepEqual(pair(await multiPost(base, multiForm({ count: 1, fields: { medical_record_id: '21', question_id: '5' } }))), [400, pc('2003')]);
  assert.deepEqual(pair(await multiPost(await serve(t, setup({ status: 'completed' }).app), multiForm({ count: 1 }))), [409, pc('4003')]);
  // A corrupted second image fails upfront before any file is persisted.
  const atomic = setup();
  const badSecond = new FormData();
  badSecond.append('medical_record_id', '21');
  badSecond.append('images', new Blob([PNG], { type: 'image/png' }), 'good.png');
  badSecond.append('images', new Blob([Buffer.from('corrupt')], { type: 'image/png' }), 'bad.png');
  assert.deepEqual(pair(await multiPost(await serve(t, atomic.app), badSecond)), [400, pc('6002')]);
  assert.equal(atomic.stored.length, 0);
});

test('upload-multiple atomicity, >20 files 1008, dual-identity and single concurrent batch cap', async (t) => {
  const multiPost = async (base, body, headers = {}) => {
    const r = await fetch(`${base}/image-attachments/upload-multiple`, { method: 'POST', body, headers });
    return { status: r.status, body: await r.json() };
  };
  const multiForm = (count) => {
    const data = new FormData();
    data.append('medical_record_id', '21');
    for (let i = 0; i < count; i += 1) data.append('images', new Blob([PNG], { type: 'image/png' }), `img-${i + 1}.png`);
    return data;
  };
  // 1) Provider failure on image #2 cleans up image #1 and writes 0 DB rows.
  const midFail = setup({ failUploadOn: 2 });
  assert.deepEqual(pair(await multiPost(await serve(t, midFail.app), multiForm(3))), [503, pc('9903')]);
  assert.equal(midFail.stored.length, 0);
  assert.equal(midFail.destroyed.length, 2);
  // 2) Record completed concurrently at FOR UPDATE rolls back and cleans up all uploaded Cloudinary assets.
  const raced = setup({ status: 'in_progress', lockStatus: 'completed' });
  assert.deepEqual(pair(await multiPost(await serve(t, raced.app), multiForm(2))), [409, pc('4003')]);
  assert.equal(raced.stored.length, 0);
  assert.equal(raced.destroyed.length, 2);
  assert.ok(raced.calls.some((c) => c.sql === 'ROLLBACK'));
  // 3) Sending 22 images (> old parts limit 20) still maps to 400 / 1008 (internal 6004).
  const manyBase = await serve(t, setup().app);
  assert.deepEqual(pair(await multiPost(manyBase, multiForm(22))), [400, pc('6004')]);
  // 4) Dual-identity user uploading to own patient record without a doctor visit succeeds on both /upload and /upload-multiple.
  const dualBase = await serve(t, setup({ visit: false }).app);
  assert.deepEqual(pair(await post(dualBase, form(), { 'x-who': 'dual' })), [201, pc('1000')]);
  assert.deepEqual(pair(await multiPost(dualBase, multiForm(2), { 'x-who': 'dual' })), [201, pc('1000')]);
  // 5) Only one batch upload-multiple runs at a time across different accounts.
  let release;
  const stalled = setup({ stall: new Promise((resolve) => { release = resolve; }) });
  const batchBase = await serve(t, stalled.app);
  const first = multiPost(batchBase, multiForm(2), { 'x-account': '30' });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const second = await multiPost(batchBase, multiForm(2), { 'x-account': '31' });
  assert.equal(second.status, 429);
  release();
  assert.equal((await first).status, 201);
});
