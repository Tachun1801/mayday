const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSheetMediaRouter } = require('../src/modules/media/sheet-media.routes');
const { createCloudinaryStorage } = require('../src/modules/media/cloudinary.client');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool and fake storage only: no test here touches a real database or provider.
const LOCATOR = 'cloudinary://synthetic/image/authenticated/mayday/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.jpg';
function setup({ account = true, row = { id: '8', uploader_id: '30', locator: LOCATOR, record_status: 'in_progress' }, list = [], fail = null, storage = 'ok' } = {}) {
  const calls = [], destroyed = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (fail && sql.startsWith(fail.prefix)) throw Object.assign(new Error('synthetic private SQL'), { code: fail.code });
    if (sql.includes('FROM public.taikhoan')) return { rows: account ? [{}] : [] };
    if (sql.includes('FOR UPDATE OF t')) return { rows: row ? [row] : [] };
    if (sql.includes('JOIN public.hosobenhan h ON h.ma_ho_so = t.ma_ho_so')) return { rows: list };
    return { rows: [], rowCount: 1 };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const mediaStorage = storage === null ? null : { owns: () => storage !== 'foreign', async destroyLocator(value) { if (storage === 'fail') throw new Error('private provider detail'); destroyed.push(value); } };
  const authenticate = (req, _res, next) => {
    const who = req.get('x-who');
    req.auth = who === 'staff' ? { staff_id: '2', account_id: '20' } : who === 'other' ? { patient_id: '4', account_id: '40' } : { patient_id: '3', account_id: '30' };
    next();
  };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const app = express(); app.use(express.json());
  app.use('/image-attachments', createSheetMediaRouter({ pool, mediaStorage, authenticate, authorize })); app.use(errorHandler);
  return { app, calls, destroyed };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, who) => fetch(base + path, { method, headers: who ? { 'x-who': who } : {} }).then(async (response) => ({ status: response.status, body: await response.json() }));
}
const pair = (r) => [r.status, r.body.code];

test('img03 lists a user\'s uploads without storage paths and with the authorized content path', async (t) => {
  const { app, calls } = setup({ list: [{ id: '8', medical_record_id: '5', file_type: 'jpg', created_at: new Date('2026-12-07T03:00:00Z') }] });
  const call = await serve(t, app);
  const r = await call('GET', '/image-attachments/user/30');
  assert.deepEqual([r.status, r.body.data], [200, [{ id: '8', medical_record_id: '5', file_url: '/api/v1/medical-records/5/attachments/8/content', file_type: 'jpg', created_at: '2026-12-07T03:00:00.000Z' }]]);
  assert.ok(calls.some((c) => c.authorize === 'media.read'));
  assert.doesNotMatch(calls.find((c) => c.sql?.includes('JOIN public.hosobenhan')).sql, /duong_dan_luu_tru/);
  assert.deepEqual(pair(await call('GET', '/image-attachments/user/30', 'staff')), [200, pc('1000')]);
});

test('img03 access: patient other account 3106 before existence, unknown account 3007, bad id 2003', async (t) => {
  const call = await serve(t, setup({ account: false }).app);
  assert.deepEqual(pair(await call('GET', '/image-attachments/user/99', 'other')), [403, pc('3106')]);
  assert.deepEqual(pair(await call('GET', '/image-attachments/user/99', 'staff')), [404, pc('3007')]);
  assert.deepEqual(pair(await call('GET', '/image-attachments/user/abc', 'staff')), [400, pc('2003')]);
});

test('img05 deletes the row first, then destroys the asset', async (t) => {
  const { app, calls, destroyed } = setup();
  const r = await (await serve(t, app))('DELETE', '/image-attachments/8');
  assert.deepEqual([r.status, r.body.code, r.body.data], [200, '1000', {}]);
  assert.deepEqual(destroyed, [LOCATOR]);
  assert.ok(calls.some((c) => c.sql?.startsWith('DELETE FROM public.tepdinhkem')));
  assert.ok(calls.some((c) => c.authorize === 'media.write'));
});

test('img05 rules: 3106 other uploader, 6005, 4003/4009, 2003 referenced, no destroy on any of them', async (t) => {
  const check = async (options, who, expected) => {
    const { app, destroyed } = setup(options);
    assert.deepEqual(pair(await (await serve(t, app))('DELETE', '/image-attachments/8', who)), expected);
    assert.deepEqual(destroyed, []);
  };
  await check({}, 'other', [403, pc('3106')]);
  await check({ row: null }, undefined, [404, pc('6005')]);
  await check({ row: { id: '8', uploader_id: '30', locator: LOCATOR, record_status: 'completed' } }, undefined, [409, pc('4003')]);
  await check({ row: { id: '8', uploader_id: '30', locator: LOCATOR, record_status: 'cancelled' } }, undefined, [409, pc('4009')]);
  await check({ fail: { prefix: 'DELETE FROM public.tepdinhkem', code: '23001' } }, undefined, [409, pc('2003')]);
});

test('img05 storage: missing provider is refused before any SQL; destroy failure after commit is reported 9903', async (t) => {
  const missing = setup({ storage: null });
  assert.deepEqual(pair(await (await serve(t, missing.app))('DELETE', '/image-attachments/8')), [503, pc('9903')]);
  assert.equal(missing.calls.filter((c) => c.sql).length, 0);
  const foreign = setup({ storage: 'foreign' });
  assert.deepEqual(pair(await (await serve(t, foreign.app))('DELETE', '/image-attachments/8')), [503, pc('9903')]);
  assert.equal(foreign.calls.some((c) => c.sql?.startsWith('DELETE FROM public.tepdinhkem')), false);
  const broken = setup({ storage: 'fail' });
  const r = await (await serve(t, broken.app))('DELETE', '/image-attachments/8');
  assert.deepEqual(pair(r), [503, pc('9903')]);
  assert.ok(broken.calls.some((c) => c.sql?.startsWith('DELETE FROM public.tepdinhkem')));
  assert.doesNotMatch(JSON.stringify(r.body), /private provider/);
});

test('storage client destroyLocator signs a destroy for the locator\'s public id and refuses foreign locators', async () => {
  const posts = [];
  const storage = createCloudinaryStorage({ cloudName: 'synthetic', apiKey: 'k', apiSecret: 's' }, { now: () => 100, fetchImpl: async (url, options) => {
    posts.push({ url, form: Object.fromEntries(options.body.entries()) });
    return new Response(JSON.stringify({ result: 'ok' }), { status: 200 });
  } });
  await storage.destroyLocator(LOCATOR);
  assert.match(posts[0].url, /\/image\/destroy$/);
  assert.equal(posts[0].form.public_id, 'mayday/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
  await assert.rejects(storage.destroyLocator('cloudinary://other/image/authenticated/mayday/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d.jpg'));
  await assert.rejects(storage.destroyLocator('not-a-locator'));
  assert.deepEqual([storage.owns(LOCATOR), storage.owns('test://fixture/1')], [true, false]);
  assert.equal(posts.length, 1);
});
