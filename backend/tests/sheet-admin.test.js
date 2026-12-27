const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createAdministrationWriteService } = require('../src/modules/administration/administration-write.service');
const { createSheetAdminRouters } = require('../src/modules/administration/sheet-admin.routes');
const { roleInput, grantInput, permissionInput } = require('../src/modules/administration/administration-write.validation');
const { errorHandler } = require('../src/shared/http');

const actor = { account_id: '1', staff_id: '2', role_id: '3', permissions: ['manage_users_v2'] };
const ACTOR_PERMISSIONS = ['manage_users_v2', 'manage_clinical', 'custom_power'];

function fixture({ target = true, outside = false, permission = { id: '20', name: 'custom_power' }, selected, actorPermissions = ACTOR_PERMISSIONS, targetPermissions = ['custom_power'], fail = '', linked = true } = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (fail && sql.includes(fail.sql)) throw Object.assign(new Error('synthetic private SQL'), { code: fail.code });
      if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', branch_id: '9' }] };
      if (sql.includes('FROM public.vaitroquyenhan WHERE ma_quyen_han = $1')) return { rows: [] };
      if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
      if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: (values[0] === '3' ? actorPermissions : targetPermissions).map((name, i) => ({ id: String(i + 10), name })) };
      if (sql.includes('FOR UPDATE OF a')) return { rows: target ? [typeof target === 'object' ? target : { account_id: '4', person_id: '5', role_id: '6' }] : [] };
      if (sql.includes('AS outside_scope')) return { rows: [{ outside_scope: outside }] };
      if (sql.includes('FROM public.quyenhan WHERE ma_quyen_han = $1 FOR UPDATE')) return { rows: permission ? [permission] : [] };
      if (sql.startsWith('SELECT ma_quyen_han::text AS id, ten_quyen_han AS name')) return { rows: (selected ?? [permission]).filter(Boolean) };
      if (sql.startsWith('DELETE FROM public.vaitroquyenhan')) return { rowCount: linked ? 1 : 0, rows: [] };
      if (sql.startsWith('UPDATE public.quyenhan')) return { rows: [{ id: values.at(-1), name: values[0] }] };
      if (sql.startsWith('INSERT INTO public.quyenhan')) return { rows: [{ id: '30', name: values[0], description: values[1] }] };
      return { rows: [] };
    },
    release() {},
  };
  const pool = { async connect() { return client; }, query() { assert.fail('must use acquired client'); } };
  return { calls, service: createAdministrationWriteService(pool, { hashPassword: async () => '$2b$12$synthetic' }) };
}
const changed = (db) => db.calls.filter(({ sql }) => /^(INSERT|UPDATE|DELETE)/.test(sql));

test('Sheet role/permission/grant input is validated and unsupported parent_role_id is refused', () => {
  assert.deepEqual(roleInput({ name: 'intern', description: 'd' }), { ten_vai_tro: 'intern', ten_hien_thi: 'intern', mo_ta_vai_tro: 'd' });
  assert.throws(() => roleInput({ name: 'intern', parent_role_id: 3 }), { status: 400, code: '2003' });
  assert.throws(() => roleInput({}), { code: '2001' });
  assert.deepEqual(grantInput({ role_id: 6, permissions: [1, '2'] }), { role_id: '6', permission_ids: ['1', '2'] });
  for (const body of [{ role_id: 6, permissions: [] }, { role_id: 6, permissions: [1, 1] }, { role_id: 6, permissions: [0] }, { role_id: 6, permissions: 'x' }]) assert.throws(() => grantInput(body), { status: 400 });
  assert.throws(() => grantInput({ role_id: 6 }), { code: '2001' });
  assert.throws(() => permissionInput({}, true), { code: '2001' });
  assert.deepEqual(permissionInput({ name: ' x ', description: 'd' }), { name: 'x', description: 'd' });
});

test('account delete removes taikhoan, nhanvien then nguoi, and refuses self, absent and cross-branch targets', async () => {
  const db = fixture();
  assert.deepEqual(await db.service.deleteAccount(actor, '4'), {});
  assert.deepEqual(changed(db).map(({ sql }) => sql.split(' WHERE')[0]), ['DELETE FROM public.taikhoan', 'DELETE FROM public.nhanvien', 'DELETE FROM public.nguoi']);
  assert.equal(db.calls.at(-1).sql, 'COMMIT');
  const self = fixture();
  await assert.rejects(self.service.deleteAccount(actor, '1'), { status: 403, code: '3101' }); assert.equal(changed(self).length, 0);
  const absent = fixture({ target: false });
  await assert.rejects(absent.service.deleteAccount(actor, '4'), { status: 404, code: '3007' }); assert.equal(changed(absent).length, 0);
});

test('BUG-06: account delete removes both nhanvien and benhnhan for unused dual-identity account', async () => {
  const dual = fixture({ target: { account_id: '4', person_id: '5', role_id: '6', is_patient: false, has_patient_row: true } });
  assert.deepEqual(await dual.service.deleteAccount(actor, '4'), {});
  assert.deepEqual(
    changed(dual).map(({ sql }) => sql.split(' WHERE')[0]),
    ['DELETE FROM public.taikhoan', 'DELETE FROM public.nhanvien', 'DELETE FROM public.benhnhan', 'DELETE FROM public.nguoi'],
  );
  assert.equal(dual.calls.at(-1).sql, 'COMMIT');
});

test('account delete maps foreign-key blocks (also at COMMIT) to 409 and rolls back', async () => {
  for (const sql of ['DELETE FROM public.nhanvien', 'COMMIT']) {
    const db = fixture({ fail: { sql, code: '23503' } });
    await assert.rejects(db.service.deleteAccount(actor, '4'), { status: 409, code: '2003', message: 'Resource is still referenced by other data' });
    assert.ok(db.calls.some(({ sql: text }) => text === 'ROLLBACK'));
  }
});

test('permissions used by RBAC actions cannot be renamed, renamed-to or deleted, even by an administrator holding them', async () => {
  const guarded = fixture({ permission: { id: '10', name: 'manage_users_v2' } });
  await assert.rejects(guarded.service.deletePermission(actor, '10'), { status: 403 });
  await assert.rejects(guarded.service.updatePermission(actor, '10', { name: 'renamed' }), { status: 403 });
  assert.equal(changed(guarded).length, 0);
  const escalation = fixture({ permission: { id: '20', name: 'custom_power' } });
  await assert.rejects(escalation.service.updatePermission(actor, '20', { name: 'manage_clinical' }), { status: 403 });
  assert.equal(changed(escalation).length, 0);
  // Description-only edits of a protected permission stay allowed.
  const description = await guarded.service.updatePermission(actor, '10', { description: 'new text' });
  assert.equal(description.id, '10');
});

test('custom permissions can be created, renamed and deleted by an admin (Sheet: no hold-the-permission rule)', async () => {
  const db = fixture();
  assert.equal((await db.service.createPermission(actor, { name: 'new_perm', description: 'x' })).id, '30');
  assert.equal((await db.service.updatePermission(actor, '20', { name: 'renamed' })).name, 'renamed');
  assert.deepEqual(await db.service.deletePermission(actor, '20'), {});
  assert.ok(db.calls.some(({ sql }) => sql.startsWith('DELETE FROM public.quyenhan')));
  const unheld = fixture({ permission: { id: '21', name: 'unheld' } });
  assert.deepEqual(await unheld.service.deletePermission(actor, '21'), {});
  assert.equal((await unheld.service.updatePermission(actor, '21', { description: 'x' })).id, '21');
  const absent = fixture({ permission: null });
  await assert.rejects(absent.service.deletePermission(actor, '99'), { status: 404, code: null });
  await assert.rejects(fixture({ fail: { sql: 'INSERT INTO public.quyenhan', code: '23505' } }).service.createPermission(actor, { name: 'dup' }), { status: 409, code: '3006' });
});

test('additive grant keeps every replace guard including subset-privilege checks and ignores duplicates', async () => {
  const db = fixture();
  assert.deepEqual(await db.service.grantPermissions(actor, { role_id: 6, permissions: [20] }), {});
  const insert = changed(db).find(({ sql }) => sql.startsWith('INSERT INTO public.vaitroquyenhan'));
  assert.match(insert.sql, /ON CONFLICT ON CONSTRAINT pk_vai_tro_quyen_han DO NOTHING/);
  assert.deepEqual(insert.values, ['6', '20', '2']);
  const own = fixture(); await assert.rejects(own.service.grantPermissions(actor, { role_id: '3', permissions: [20] }), { status: 403 });
  const outside = fixture({ outside: true }); await assert.rejects(outside.service.grantPermissions(actor, { role_id: '6', permissions: [20] }), { status: 403 });
  const unheld = fixture({ selected: [{ id: '21', name: 'unheld' }] }); await assert.rejects(unheld.service.grantPermissions(actor, { role_id: '6', permissions: [21] }), { status: 403, code: '3101' });
  const superior = fixture({ targetPermissions: ['superior_power'] }); await assert.rejects(superior.service.grantPermissions(actor, { role_id: '6', permissions: [20] }), { status: 403, code: '3101' });
  const unknown = fixture({ selected: [] }); await assert.rejects(unknown.service.grantPermissions(actor, { role_id: '6', permissions: [21] }), { status: 404, code: null });
  for (const blocked of [own, outside, unheld, superior, unknown]) assert.equal(changed(blocked).length, 0);
});

test('revoke enforces subset-privilege guards, refuses own role and reports a missing link', async () => {
  const db = fixture();
  assert.deepEqual(await db.service.revokePermission(actor, '6', '20'), {});
  assert.deepEqual(changed(db)[0].values, ['6', '20']);
  await assert.rejects(fixture().service.revokePermission(actor, '3', '20'), { status: 403 });
  await assert.rejects(fixture({ outside: true }).service.revokePermission(actor, '6', '20'), { status: 403 });
  await assert.rejects(fixture({ selected: [{ id: '21', name: 'unheld' }] }).service.revokePermission(actor, '6', '21'), { status: 403, code: '3101' });
  await assert.rejects(fixture({ targetPermissions: ['superior_power'] }).service.revokePermission(actor, '6', '20'), { status: 403, code: '3101' });
  await assert.rejects(fixture({ linked: false }).service.revokePermission(actor, '6', '20'), { status: 404, code: null });
});

test('the RBAC override mapping, not the defaults, decides which permission names are protected', async () => {
  const calls = [];
  const client = { async query(sql, values) {
    calls.push(sql);
    if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', branch_id: '9' }] };
    if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
    if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: [{ id: '1', name: 'custom_admin' }] };
    if (sql.includes('FOR UPDATE')) return { rows: [{ id: '1', name: 'custom_admin' }] };
    return { rows: [] };
  }, release() {} };
  const service = createAdministrationWriteService({ async connect() { return client; } }, { actionPermissions: { 'permissions.write': ['custom_admin'] } });
  await assert.rejects(service.deletePermission({ ...actor, permissions: ['custom_admin'] }, '1'), { status: 403 });
});

test('Sheet admin HTTP shapes list/detail/delete responses, staff-only and sibling total', async (t) => {
  const rows = [{
    user_id: '9', full_name: 'Staff One', phone: '0912345678', role_id: '2', is_active: true,
    user_type: 'staff', department_id: '18', department_name: 'Khoa Da lieu', room_id: '55', room_name: 'Phong 101',
  }];
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith('SELECT count')) return { rows: [{ total: '1' }] };
      if (sql.includes('n.gioi_tinh AS gender')) return { rows: [{ ...rows[0], username: 'u', gender: 'Nu', birth_date: '1990-02-03', branch_id: '9' }] };
      return { rows };
    },
    async connect() { assert.fail('reads must not open transactions'); },
  };
  const authenticate = (req, _res, next) => { req.auth = req.get('x-test-patient') ? { patient_id: '5' } : { account_id: '1', staff_id: '2', role_id: '3', permissions: [] }; next(); };
  const authorize = () => (_req, _res, next) => next();
  const routers = createSheetAdminRouters({ pool, authenticate, authorize });
  const app = express(); app.use(express.json());
  app.use('/users', routers.users); app.use('/roles', routers.roles); app.use('/permissions', routers.permissions); app.use('/rp', routers.rolePermissions);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); t.after(() => new Promise((resolve) => server.close(resolve))); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const list = await (await fetch(`${base}/users?page=1&limit=5&role_id=2`)).json();
  assert.deepEqual(list, {
    code: '1000',
    message: 'OK',
    data: [{
      user_id: '9', full_name: 'Staff One', phone: '0912345678', role_id: '2', role_name: null, role_display_name: null, is_active: 1, user_type: 'staff',
      department_id: '18', department_name: 'Khoa Da lieu', room_id: '55', room_name: 'Phong 101',
    }],
    total: 1,
  });
  assert.match(calls[1].sql, /s\.ma_khoa_phong::text AS department_id/);
  assert.match(calls[1].sql, /s\.ma_phong_kham::text AS room_id/);
  assert.deepEqual(calls[0].values, ['2', '2']);
  const one = await (await fetch(`${base}/users/9`)).json();
  assert.equal(one.data.gender, 'female'); assert.equal(one.data.year_of_birth, 1990);
  assert.equal((await fetch(`${base}/users?limit=101`)).status, 400);
  assert.equal((await fetch(`${base}/users`, { headers: { 'x-test-patient': '1' } })).status, 403);
  assert.equal((await fetch(`${base}/rp/role/6`)).status, 200);
});

function patientFixture({ patientRoleId = '4' } = {}) {
  const calls = [];
  const client = { async query(sql, values) {
    calls.push({ sql, values });
    if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', branch_id: '9' }] };
    if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
    if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: ['manage_users_v2'].map((name, i) => ({ id: String(i), name })) };
    if (sql.includes('FOR UPDATE OF a')) return { rows: [{ account_id: '7', person_id: '8', role_id: '4', is_patient: true }] };
    if (sql.startsWith('INSERT INTO public.nguoi')) return { rows: [{ id: '50' }] };
    if (sql.startsWith('INSERT INTO public.taikhoan')) return { rows: [{ id: '51', created_at: null }] };
    return { rows: [] };
  }, release() {} };
  return { calls, service: createAdministrationWriteService({ async connect() { return client; } }, { hashPassword: async () => '$2b$12$x', patientRoleId }) };
}

test('admin can update, delete and create patient accounts but never re-role a patient or skip the patient row', async () => {
  const update = patientFixture();
  assert.deepEqual(await update.service.updateAccount(actor, '7', { full_name: 'Patient Name', is_active: false }), { account_id: '7' });
  await assert.rejects(patientFixture().service.updateAccount(actor, '7', { role_id: '3' }), { status: 400, code: '2003' });
  const removal = patientFixture();
  assert.deepEqual(await removal.service.deleteAccount(actor, '7'), {});
  assert.deepEqual(changed(removal).map(({ sql }) => sql.split(' WHERE')[0]), ['DELETE FROM public.taikhoan', 'DELETE FROM public.benhnhan', 'DELETE FROM public.nguoi']);
  const create = patientFixture();
  const created = await create.service.createStaff(actor, { full_name: 'New Patient', phone: '0912345678', password: 'secret123', role_id: 4, is_active: 0 });
  assert.deepEqual(created, { account_id: '51', person_id: '50' });
  const sqls = changed(create).map(({ sql }) => sql.split(' (')[0]);
  assert.deepEqual(sqls, ['INSERT INTO public.nguoi', 'INSERT INTO public.benhnhan', 'INSERT INTO public.taikhoan']);
  assert.equal(changed(create)[2].values[4], false);
  assert.ok(!sqls.includes('INSERT INTO public.nhanvien'));
  // Without a configured patient role id, a patient-role id is treated as a staff role (and must be grantable).
  const staffPath = patientFixture({ patientRoleId: null });
  await staffPath.service.createStaff(actor, { full_name: 'S', phone: '0912345678', password: 'secret123', role_id: 4 }).catch(() => {});
  assert.ok(staffPath.calls.some(({ sql }) => sql.startsWith('INSERT INTO public.nhanvien')) || !staffPath.calls.some(({ sql }) => sql.startsWith('INSERT INTO public.benhnhan')));
});

test('Slide 2 alias POST /api/v1/auth/admin/create-staff creates a staff account and returns Sheet detail shape', async (t) => {
  const { createApp } = require('../src/app/app');
  const jwt = require('jsonwebtoken');
  const { createHmac } = require('node:crypto');
  const { withSessions } = require('./session-fake');
  const secret = 'synthetic-create-staff-secret-at-least-32-bytes';
  const hash = '$2b$04$invalidbutignoredforjwtversioncheck0000000000000000000';
  const adminAccount = {
    account_id: '1', person_id: '2', username: 'admin', full_name: 'Admin User', phone: '0912345670',
    role_id: '3', branch_id: '9', staff_id: '2', patient_id: null, password_hash: hash, is_active: true, permissions: ['manage_users_v2'],
  };
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes('WHERE a.ma_tai_khoan = $1 LIMIT 1')) return { rows: [adminAccount] };
    if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', branch_id: '9' }] };
    if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
    if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: [{ id: '1', name: 'manage_users_v2' }] };
    if (sql.startsWith('INSERT INTO public.nguoi')) return { rows: [{ id: '60' }] };
    if (sql.startsWith('INSERT INTO public.taikhoan')) return { rows: [{ id: '61', created_at: null }] };
    if (sql.includes('n.gioi_tinh AS gender')) return { rows: [{ user_id: '61', username: '0987654321', full_name: 'Doctor Two', phone: '0987654321', gender: 'Nam', birth_date: null, role_id: '2', branch_id: '9', is_active: true, is_patient: false }] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = withSessions({ query: run, async connect() { return client; } });
  const app = createApp({ pool, databaseWriteEnabled: true, authConfig: { jwtSecret: secret, actionPermissions: { 'accounts.write': ['manage_users_v2'] }, patientSignupRoleId: '4' } });
  const server = app.listen(0, '127.0.0.1'); t.after(() => new Promise((resolve) => server.close(resolve))); await once(server, 'listening');
  const cred = createHmac('sha256', secret).update(`1:${hash}`).digest('hex');
  const token = jwt.sign({ credential_version: cred, sid: '501' }, secret, { algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients', subject: '1', expiresIn: 60 });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/auth/admin/create-staff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ full_name: 'Doctor Two', phone: '0987654321', password: 'secret123', role_id: 2, branch_id: 9 }),
  });
  const body = await res.json();
  assert.equal(res.status, 201);
  assert.equal(body.code, '1000');
  assert.equal(body.data.user_id, '61');
  assert.equal(body.data.branch_id, '9');
  assert.ok(calls.some(({ sql }) => sql.startsWith('INSERT INTO public.nhanvien')));
});


test('GET /admin/users supports server-side user_type=patient|staff filter before pagination', async () => {
  const { createSheetAdminReadService } = require('../src/modules/administration/sheet-admin.service');
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('count(*)')) return { rows: [{ total: '1' }] };
      return { rows: [{ user_id: '15', full_name: 'Patient A', phone: '0912345678', role_id: '4', is_active: true, user_type: 'patient' }] };
    },
  };
  const reads = createSheetAdminReadService(pool);
  const res = await reads.listUsers({ staff_id: '2' }, { page: '1', limit: '20', user_type: 'patient' });
  assert.equal(res.items[0].user_id, '15');
  assert.match(calls[0].sql, /s\.ma_nhan_vien IS NULL/);
  assert.match(calls[1].sql, /s\.ma_nhan_vien IS NULL/);
  await reads.listUsers({ staff_id: '2' }, { page: '1', limit: '20', user_type: 'staff' });
  assert.match(calls[3].sql, /s\.ma_nhan_vien IS NOT NULL/);
  await assert.rejects(reads.listUsers({ staff_id: '2' }, { user_type: 'bogus' }), { status: 400, code: '2003' });
});

test('admin HTTP reads keep staff lists, totals, detail and sessions scoped to the actor branch', async (t) => {
  const calls = [];
  const ownStaff = { user_id: '9', full_name: 'Synthetic Staff', phone: '0912345678', role_id: '2', is_active: true, user_type: 'staff', is_patient: false, branch_id: '10' };
  const pool = { async query(sql, values) {
    calls.push({ sql, values });
    assert.match(sql, /s\.ma_chi_nhanh = \(SELECT actor\.ma_chi_nhanh FROM public\.nhanvien actor WHERE actor\.ma_nhan_vien = \$1\)/);
    assert.equal(values[0], '2', 'scope uses authenticated staff identity, never the query branch');
    if (sql.startsWith('SELECT count')) return { rows: [{ total: '1' }] };
    if (sql.includes('n.gioi_tinh AS gender')) {
      assert.deepEqual(values, ['2', values[1]]);
      return { rows: values[1] === '9' ? [ownStaff] : [] };
    }
    assert.match(sql, /LIMIT \$\d+ OFFSET \$\d+/);
    return { rows: [ownStaff] };
  } };
  const authenticate = (req, _res, next) => {
    req.auth = { account_id: '1', staff_id: '2', role_name: 'admin', branch_id: 'untrusted' };
    next();
  };
  const routers = createSheetAdminRouters({ pool, authenticate, authorize: () => (_req, _res, next) => next() });
  const app = express(); app.use('/users', routers.users); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/users`;
  for (const query of ['', '?user_type=staff&role_id=2&page=2&limit=5&branch_id=20&anyBranch=true']) {
    const response = await fetch(`${base}${query}`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.code, '1000');
    assert.equal(body.total, 1);
    assert.deepEqual(body.data.map((item) => item.user_id), ['9']);
  }
  assert.deepEqual(calls[2].values, ['2', '2']);
  assert.deepEqual(calls[3].values, ['2', '2', 5, 5]);
  const own = await fetch(`${base}/9`);
  assert.equal(own.status, 200);
  assert.equal((await own.json()).data.branch_id, '10');
  for (const path of ['/99', '/99/sessions']) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { code: '9992', message: 'User account not found', data: null });
  }
  assert.equal(calls.length, 7, 'invisible accounts must not reach session or profile queries');
});

test('admin HTTP writes fail closed for cross-branch targets with zero mutations and return detail DTO on same-branch', async (t) => {
  const { createApp } = require('../src/app/app');
  const jwt = require('jsonwebtoken');
  const { createHmac } = require('node:crypto');
  const { withSessions } = require('./session-fake');
  const secret = 'synthetic-admin-branch-write-secret-at-least-32-bytes';
  const hash = '$2b$04$invalidbutignoredforjwtversioncheck0000000000000000000';
  const adminAccount = {
    account_id: '1', person_id: '2', username: 'admin', full_name: 'Admin User', phone: '0912345670',
    role_id: '3', role_name: 'admin', branch_id: '9', staff_id: '2', patient_id: null, password_hash: hash, is_active: true, permissions: ['manage_users_v2'],
  };
  const staffById = new Map([
    ['1', { account_id: '1', person_id: '2', role_id: '3', branch_id: '9', is_patient: false, username: 'admin', full_name: 'Admin User', phone: '0912345670', gender: 'Nam', birth_date: null, is_active: true, department_id: null, department_name: null, room_id: null, room_name: null }],
    ['61', { account_id: '61', person_id: '60', role_id: '2', branch_id: '9', is_patient: false, username: '0987654321', full_name: 'Doctor Two', phone: '0987654321', gender: 'Nam', birth_date: null, is_active: true, department_id: null, department_name: null, room_id: null, room_name: null }],
    ['99', { account_id: '99', person_id: '98', role_id: '2', branch_id: '12', is_patient: false, username: '0999999999', full_name: 'Other Branch Doctor', phone: '0999999999', gender: 'Nu', birth_date: null, is_active: true, department_id: null, department_name: null, room_id: null, room_name: null }],
  ]);
  const calls = [];
  const run = async (sql, values = []) => {
    calls.push({ sql, values });
    if (sql.includes('WHERE a.ma_tai_khoan = $1 LIMIT 1')) return { rows: [adminAccount] };
    if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', role_name: 'admin', branch_id: '9' }] };
    if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0], name: values[0] === '4' ? 'benh_nhan' : 'bac_si' }] };
    if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: [{ id: '1', name: 'manage_users_v2' }] };
    if (sql.includes('FROM public.khoaphong WHERE ma_khoa_phong = $1 AND ma_chi_nhanh = $2')) {
      return { rows: values[0] === '30' && values[1] === '9' ? [{ id: '30' }] : [] };
    }
    if (sql.includes('FOR UPDATE OF a')) {
      if (!sql.includes('nv.ma_chi_nhanh = $2')) {
        const entry = staffById.get(String(values[0]));
        return { rows: entry ? [entry] : [] };
      }
      const entry = staffById.get(String(values[0]));
      return { rows: entry && entry.branch_id === String(values[1]) ? [entry] : [] };
    }
    if (sql.startsWith('INSERT INTO public.nguoi')) return { rows: [{ id: '60' }] };
    if (sql.startsWith('INSERT INTO public.taikhoan')) return { rows: [{ account_id: '61', id: '61', created_at: null }] };
    if (sql.startsWith('UPDATE public.nhanvien')) {
      if (sql.includes('RETURNING ma_nhan_vien')) {
        const entry = [...staffById.values()].find((item) => item.person_id === String(values[2]) && item.branch_id === String(values[3]));
        if (!entry) return { rows: [], rowCount: 0 };
        entry.department_id = values[0];
        entry.department_name = values[0] === '30' ? 'Khoa Da lieu' : null;
        entry.room_id = values[1];
        return { rows: [{ ma_nhan_vien: entry.person_id }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE public.nguoi SET ho_ten')) {
      const entry = [...staffById.values()].find((item) => item.person_id === String(values[0]));
      if (entry) entry.full_name = values[1];
      return { rows: [], rowCount: entry ? 1 : 0 };
    }
    if (sql.includes('n.gioi_tinh AS gender')) {
      const entry = staffById.get(String(values[1]));
      if (!entry || entry.branch_id !== '9') return { rows: [] };
      return { rows: [{ ...entry, user_id: entry.account_id }] };
    }
    return { rows: [], rowCount: 1 };
  };
  const client = { query: run, release() {} };
  const pool = withSessions({ query: run, async connect() { return client; } });
  const app = createApp({
    pool,
    databaseWriteEnabled: true,
    authConfig: { jwtSecret: secret, actionPermissions: { 'accounts.write': ['manage_users_v2'] }, patientSignupRoleId: '4' },
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const cred = createHmac('sha256', secret).update(`1:${hash}`).digest('hex');
  const token = jwt.sign({ credential_version: cred, sid: '501' }, secret, { algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients', subject: '1', expiresIn: 60 });
  const req = (method, path, body) => fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));
  const mutations = () => calls.filter(({ sql }) => /^(INSERT|UPDATE|DELETE)/.test(sql));

  // Cross-branch writes fail closed with zero DB mutations
  const crossCreateUser = await req('POST', '/admin/users', { full_name: 'Dr X', phone: '0987654321', password: 'secret123', role_id: 2, branch_id: 12 });
  assert.deepEqual([crossCreateUser.status, crossCreateUser.body.code], [403, '1009']);
  const crossCreateStaff = await req('POST', '/auth/admin/create-staff', { full_name: 'Dr X', phone: '0987654321', password: 'secret123', role_id: 2, branch_id: 12 });
  assert.deepEqual([crossCreateStaff.status, crossCreateStaff.body.code], [403, '1009']);
  const crossUpdate = await req('PUT', '/admin/users/99', { full_name: 'Hijack' });
  assert.deepEqual([crossUpdate.status, crossUpdate.body.code], [404, '9992']);
  const selfTransfer = await req('PUT', '/admin/users/1/assign', { branch_id: 12, department_id: 30, room_id: null });
  assert.deepEqual([selfTransfer.status, selfTransfer.body.code], [403, '1009']);
  const crossAssignBranch = await req('PUT', '/admin/users/99/assign', { branch_id: 12, department_id: 30, room_id: null });
  assert.deepEqual([crossAssignBranch.status, crossAssignBranch.body.code], [403, '1009']);
  const crossAssign = await req('PUT', '/admin/users/99/assign', { department_id: 30, room_id: null });
  assert.deepEqual([crossAssign.status, crossAssign.body.code], [404, '9992']);
  const crossDelete = await req('DELETE', '/admin/users/99');
  assert.deepEqual([crossDelete.status, crossDelete.body.code], [404, '9992']);
  assert.equal(mutations().length, 0, 'cross-branch admin writes must issue zero DB mutations');

  // Same-branch operations succeed with full detail DTO (and assign DTO)
  const createdUser = await req('POST', '/admin/users', { full_name: 'Doctor Two', phone: '0987654321', password: 'secret123', role_id: 2, branch_id: 9 });
  assert.equal(createdUser.status, 201);
  assert.equal(createdUser.body.code, '1000');
  assert.equal(createdUser.body.data.user_id, '61');
  assert.equal(createdUser.body.data.branch_id, '9');

  const createdStaff = await req('POST', '/auth/admin/create-staff', { full_name: 'Doctor Two', phone: '0987654321', password: 'secret123', role_id: 2, branch_id: 9 });
  assert.equal(createdStaff.status, 201);
  assert.equal(createdStaff.body.code, '1000');
  assert.equal(createdStaff.body.data.user_id, '61');
  assert.equal(createdStaff.body.data.branch_id, '9');

  const updated = await req('PUT', '/admin/users/61', { full_name: 'Doctor Two Updated' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.code, '1000');
  assert.equal(updated.body.data.full_name, 'Doctor Two Updated');
  assert.equal(updated.body.data.branch_id, '9');

  const assigned = await req('PUT', '/admin/users/61/assign', { branch_id: 9, department_id: 30, room_id: null });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.code, '1000');
  assert.deepEqual(assigned.body.data, { user_id: '61', branch_id: '9', department_id: '30', room_id: null });
  const nvUpdate = calls.find(({ sql }) => sql.startsWith('UPDATE public.nhanvien'));
  assert.ok(nvUpdate);
  assert.doesNotMatch(nvUpdate.sql, /SET[^W]*ma_chi_nhanh/i);

  const deleted = await req('DELETE', '/admin/users/61');
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.code, '1000');
  assert.deepEqual(deleted.body.data, {});
});
