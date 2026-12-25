const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createFacilityAdminRouters } = require('../src/modules/administration/facility-admin.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

// Fake pool only: no test here touches a real database.
function setup({ clash = false, rowCount = 1, fail = null, rows = [{ id: '5', name: 'X' }] } = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (fail && sql.startsWith(fail.prefix)) throw Object.assign(new Error('synthetic private SQL'), { code: fail.code });
    if (sql.includes('SELECT 1 FROM')) return { rows: clash ? [{}] : [] };
    if (sql.startsWith('INSERT')) return { rows: [{ id: '5' }] };
    if (sql.startsWith('UPDATE') || sql.startsWith('DELETE')) return { rowCount, rows: [] };
    return { rows };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const authenticate = (req, _res, next) => { req.auth = req.get('x-patient') ? { patient_id: '3' } : { account_id: '1', staff_id: '2', permissions: [] }; next(); };
  const authorize = (action) => (_req, _res, next) => { calls.push({ authorize: action }); next(); };
  const routers = createFacilityAdminRouters({ pool, authenticate, authorize });
  const app = express(); app.use(express.json());
  app.use('/branches', routers.branches); app.use('/departments', routers.departments); app.use('/rooms', routers.rooms);
  app.use(errorHandler);
  return { app, calls };
}
async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, headers = {}) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (response) => ({ status: response.status, body: await response.json() }));
}
const sqlOf = (calls, prefix) => calls.find(({ sql }) => sql?.startsWith(prefix));

test('branches: create validates, checks the name and returns the Sheet fields', async (t) => {
  const { app, calls } = setup({ rows: [{ id: '5', name: 'Main', address: 'A', phone: '0123', is_active: true }] });
  const call = await serve(t, app);
  const created = await call('POST', '/branches', { name: ' Main ', address: 'A', phone: '0123' });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.data, { id: '5', name: 'Main', address: 'A', phone: '0123', is_active: true });
  assert.deepEqual(sqlOf(calls, 'INSERT').values, ['Main', 'A', '0123']);
  assert.match(sqlOf(calls, 'INSERT').sql, /INSERT INTO public\.chinhanh \(ten_chi_nhanh, dia_chi, so_dien_thoai\)/);
  for (const [body, code] of [[{ name: 'x', address: 'a' }, '2001'], [{}, '2001'], [{ name: 'x', address: 'a', phone: '1', role: 'z' }, '2003'], [{ name: 5, address: 'a', phone: '1' }, '2003']]) {
    const bad = await call('POST', '/branches', body);
    assert.equal(bad.status, 400); assert.equal(bad.body.code, pc(code));
  }
});

test('branches: duplicate names, missing ids and empty updates use the documented codes', async (t) => {
  const duplicateName = await serve(t, setup({ clash: true }).app);
  const clash = await duplicateName('POST', '/branches', { name: 'Main', address: 'A', phone: '0123' });
  assert.deepEqual([clash.status, clash.body.code], [409, pc('3006')]);
  const clashOnUpdate = await duplicateName('PUT', '/branches/5', { name: 'Main' });
  assert.deepEqual([clashOnUpdate.status, clashOnUpdate.body.code], [409, pc('3006')]);
  const absent = await serve(t, setup({ rowCount: 0, rows: [] }).app);
  for (const [method, path, body] of [['PUT', '/branches/9', { name: 'x' }], ['DELETE', '/branches/9'], ['GET', '/branches/9']]) {
    const response = await absent(method, path, body);
    assert.deepEqual([response.status, response.body.code], [404, '9992']);
  }
  const empty = await absent('PUT', '/branches/9', {});
  assert.deepEqual([empty.status, empty.body.code], [400, pc('2001')]);
  assert.equal((await absent('GET', '/branches/abc')).status, 400);
});

test('branch delete is a real DELETE and a foreign-key block (even at COMMIT) becomes 409', async (t) => {
  const plain = setup();
  const call = await serve(t, plain.app);
  assert.deepEqual((await call('DELETE', '/branches/5')).body, { code: pc('1000'), message: 'OK', data: {} });
  assert.deepEqual(sqlOf(plain.calls, 'DELETE').values, ['5']);
  for (const [prefix, code] of [['DELETE', '23503'], ['DELETE', '23001'], ['COMMIT', '23503']]) {
    const blocked = setup({ fail: { prefix, code } });
    const response = await (await serve(t, blocked.app))('DELETE', '/branches/5');
    assert.deepEqual([response.status, response.body.code], [409, pc('2003')]);
    assert.ok(blocked.calls.some(({ sql }) => sql === 'ROLLBACK'));
    assert.doesNotMatch(JSON.stringify(response.body), /synthetic/);
  }
});

test('departments: branch_id is required, defaults the type, can move branches and filters the list', async (t) => {
  const { app, calls } = setup({ rows: [{ id: '5', name: 'Da lieu', branch_id: '2', description: null, department_type: 'Chuyen khoa' }] });
  const call = await serve(t, app);
  assert.equal((await call('POST', '/departments', { name: 'Da lieu' })).body.code, pc('2001'));
  const created = await call('POST', '/departments', { name: 'Da lieu', description: 'd', branch_id: 2 });
  assert.equal(created.status, 201);
  assert.deepEqual(sqlOf(calls, 'INSERT').values, ['Da lieu', 'd', '2', 'Chuyen khoa']);
  assert.equal((await call('PUT', '/departments/5', { branch_id: 3 })).status, 200);
  assert.deepEqual(sqlOf(calls, 'UPDATE').values, ['3', '5']);
  await call('GET', '/departments?branch_id=2');
  const list = calls.filter(({ sql }) => sql?.startsWith('SELECT') && sql.includes('FROM public.khoaphong')).at(-1);
  assert.match(list.sql, /WHERE ma_chi_nhanh = \$1/); assert.deepEqual(list.values, ['2']);
  assert.equal((await call('GET', '/departments?branch_id=x')).status, 400);
});

test('departments: unknown branch (FK) is 400 and a clash inside one branch is 409', async (t) => {
  const missingBranch = await serve(t, setup({ fail: { prefix: 'INSERT', code: '23503' } }).app);
  const bad = await missingBranch('POST', '/departments', { name: 'x', branch_id: '99' });
  assert.deepEqual([bad.status, bad.body.code], [400, pc('2003')]);
  const unique = await serve(t, setup({ fail: { prefix: 'UPDATE', code: '23505' } }).app);
  const dup = await unique('PUT', '/departments/5', { name: 'x' });
  assert.deepEqual([dup.status, dup.body.code], [409, pc('3006')]);
});

test('S2-08: department delete does not detach rooms and rolls back 409 on remaining FK references', async (t) => {
  const sql = [
    'BEGIN',
    'SELECT 1 FROM public.khoaphong WHERE ma_khoa_phong = $1 FOR UPDATE',
    'DELETE FROM public.khoaphong WHERE ma_khoa_phong = $1',
  ];
  for (const [fail, expected, final] of [[null, 200, 'COMMIT'], [{ prefix: 'DELETE', code: '23503' }, 409, 'ROLLBACK']]) {
    const fixture = setup({ clash: true, fail });
    const call = await serve(t, fixture.app);
    assert.equal((await call('DELETE', '/departments/5')).status, expected);
    assert.deepEqual(fixture.calls.filter(entry => entry.sql).map(entry => entry.sql), [...sql, final]);
    assert.deepEqual(fixture.calls.filter(entry => entry.values).map(entry => entry.values), [['5'], ['5']]);
  }
});

test('rooms: refuse description (no column), accept department_id or branch_id, and never move a room between branches', async (t) => {
  const { app, calls } = setup({ rows: [{ id: '5', name: 'P1', branch_id: '2', department_id: null, department_name: null }] });
  const call = await serve(t, app);
  const refused = await call('POST', '/rooms', { name: 'P1', branch_id: 2, description: 'x' });
  assert.deepEqual([refused.status, refused.body.code], [400, pc('2003')]);
  assert.match(refused.body.message, /not supported by the database schema/);
  assert.equal((await call('POST', '/rooms', { name: 'P1' })).body.code, pc('2001'));
  assert.equal((await call('POST', '/rooms', { name: 'P1', branch_id: 2 })).status, 201);
  assert.deepEqual(sqlOf(calls, 'INSERT').values, ['P1', '2']);
  const moved = await call('PUT', '/rooms/5', { branch_id: 3 });
  assert.deepEqual([moved.status, moved.body.code], [400, pc('2003')]);
  assert.equal((await call('PUT', '/rooms/5', { name: 'P2' })).status, 200);
  assert.equal((await call('PUT', '/rooms/5', { department_id: 3 })).status, 200);

  // S3-#7: creating or updating a room with a department from another branch returns 400/2003
  const mismatch = await call('POST', '/rooms', { name: 'P3', branch_id: 99, department_id: 3 });
  assert.deepEqual([mismatch.status, mismatch.body.code], [400, pc('2003')]);
});

test('every route needs a staff caller with the admin capability', async (t) => {
  const { app, calls } = setup();
  const call = await serve(t, app);
  const patient = await call('GET', '/branches', undefined, { 'x-patient': '1' });
  assert.deepEqual([patient.status, patient.body.code], [403, pc('3101')]);
  assert.equal(calls.length, 0);
  await call('GET', '/rooms'); await call('POST', '/rooms', { name: 'a', branch_id: 1 }); await call('DELETE', '/rooms/1');
  assert.deepEqual(calls.filter((entry) => entry.authorize).map((entry) => entry.authorize), ['accounts.read', 'accounts.write', 'accounts.write']);
});
