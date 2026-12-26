const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAdministrationWriteService } = require('../src/modules/administration/administration-write.service');
const { staffInput, accountPatch } = require('../src/modules/administration/administration-write.validation');
const actor = { account_id: '1', staff_id: '2', role_id: '3', permissions: ['manage_users', 'manage_clinical'] };
function fixture({ outside = false, target = true, targetPermissions = ['manage_clinical'], selectedPermissions = ['manage_clinical'], actorPermissions = actor.permissions, fail = '' } = {}) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (fail && sql.includes(fail)) throw Object.assign(new Error('synthetic secret'), { code: '23503' });
      if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', branch_id: '9' }] };
      if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
      if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: (values[0] === '3' ? actorPermissions : targetPermissions).map((name, i) => ({ id: String(i + 10), name })) };
      if (sql.includes('FOR UPDATE OF a')) { assert.deepEqual(values, ['4', '9']); return { rows: target ? [{ account_id: '4', person_id: '5', role_id: '6' }] : [] }; }
      if (sql.includes('AS outside_scope')) return { rows: [{ outside_scope: outside }] };
      if (sql.startsWith('SELECT ma_quyen_han')) return { rows: selectedPermissions.map((name, i) => ({ id: String(i + 10), name })) };
      if (sql.startsWith('INSERT INTO public.nguoi')) return { rows: [{ id: '22' }] };
      if (sql.startsWith('INSERT INTO public.taikhoan')) return { rows: [{ account_id: '33' }] };
      if (sql.startsWith('INSERT INTO public.vaitro ')) return { rows: [{ role_id: '44' }] };
      return { rows: [] };
    },
    release() { calls.push({ sql: 'release' }); },
  };
  const pool = { async connect() { return client; }, query() { assert.fail('must use acquired client'); } };
  return { calls, service: createAdministrationWriteService(pool, { hashPassword: async () => '$2b$12$synthetic-hash-never-returned' }) };
}
const changed = (db) => db.calls.filter(({ sql }) => /^(INSERT|UPDATE|DELETE)/.test(sql));
test('staff validation rejects identity injection, phone/hash mistakes and bcrypt truncation', () => {
  const valid = { username: 'synthetic', password: 'synthetic-password', full_name: 'Synthetic Staff', phone: '0000000000', role_id: '6' };
  for (const body of [
    { ...valid, department_id: 'x' }, { ...valid, room_id: 'x' }, { ...valid, department_id: null, room_id: '1' }, { ...valid, username: '0987654321' }, { ...valid, gender: 'x' }, { ...valid, password: 'short' },
    { ...valid, password: '            ' }, { ...valid, password: '\t\n\r \u00a0\u2003\t\n\r \u00a0\u2003' },
    { ...valid, password: 'valid-12-byte\0null' }, { ...valid, password: 'é'.repeat(37) },
    { ...valid, phone: 'abc' }, { ...valid, role_id: 6.5 }, { ...valid, role_id: 'x' }, { ...valid, is_active: 2 },
  ]) assert.throws(() => staffInput(body));
  assert.equal(staffInput({ ...valid, password: '  kept-spaces  ' }).password, '  kept-spaces  ');
  assert.equal(staffInput({ full_name: 'S T', phone: '0912345678', password: 'synthetic-password', role_id: '6', gender: 'male', branch_id: '2' }).username, '0912345678');
  assert.throws(() => staffInput({ full_name: 'S T', password: 'synthetic-password', role_id: '6' }), { code: '2001' });
  assert.throws(() => accountPatch({ password_hash: 'synthetic' }));
  assert.throws(() => accountPatch({ is_active: 2 }));
  assert.equal(accountPatch({ is_active: 0 }).is_active, false);
  assert.equal(accountPatch({ gender: 'male' }).gender, 'Nam');
  assert.equal(staffInput({ username: 'a', password: 'synthetic-password', full_name: 'S', phone: '0000000000', role_id: 6 }).role_id, '6');
});
test('staff creation derives branch and writes person/staff/account atomically without leaking hash', async () => {
  const db = fixture();
  const result = await db.service.createStaff(actor, { username: 'synthetic', password: 'synthetic-password', full_name: 'Synthetic Staff', phone: '0000000000', role_id: '6' });
  assert.deepEqual(result, { account_id: '33', person_id: '22' });
  assert.deepEqual(changed(db)[1].values, ['22', '9']);
  assert.match(changed(db)[2].values[3], /^\$2b\$12\$/);
  assert.doesNotMatch(JSON.stringify(result), /password|hash|synthetic/);
  assert.equal(db.calls.at(-2).sql, 'COMMIT');
});
test('staff creation cannot grant a role with permissions the administrator lacks', async () => {
  const db = fixture({ targetPermissions: ['unheld-permission'] });
  await assert.rejects(db.service.createStaff(actor, { username: 'synthetic', password: 'synthetic-password', full_name: 'Synthetic Staff', phone: '0000000000', role_id: '6' }), (error) => error.status === 403);
  assert.equal(changed(db).length, 0);
});
test('account updates lock targets within actor branch and reject absent/cross-branch staff', async () => {
  const db = fixture();
  assert.deepEqual(await db.service.updateAccount(actor, '4', { full_name: 'Synthetic Updated', is_active: false }), { account_id: '4' });
  assert.equal(changed(db).length, 2);
  assert.ok(changed(db).every(({ sql }) => !sql.includes('Synthetic Updated')));
  const wrong = fixture({ target: false });
  await assert.rejects(wrong.service.updateAccount(actor, '4', { is_active: false }), (error) => error.status === 404 && error.code === '3007');
  assert.equal(changed(wrong).length, 0);
});
test('self role/activity changes, patient-only identities and stale revoked privileges fail closed', async () => {
  for (const body of [{ role_id: '6' }, { is_active: false }, { is_active: true }]) {
    const db = fixture(); await assert.rejects(db.service.updateAccount(actor, '1', body), (error) => error.status === 403); assert.equal(changed(db).length, 0);
  }
  const db = fixture({ actorPermissions: ['manage_users'] });
  await assert.rejects(db.service.updateAccount(actor, '4', { is_active: false }), (error) => error.status === 403); assert.equal(changed(db).length, 0);
  await assert.rejects(fixture().service.updateAccount({ account_id: '1', patient_id: '2' }, '4', { is_active: false }), (error) => error.status === 403);
});
test('role permission replacement locks role, enforces branch/privilege scope and records grantor', async () => {
  const db = fixture(); assert.deepEqual(await db.service.replacePermissions(actor, '6', { permission_ids: ['10'] }), { role_id: '6' });
  assert.ok(db.calls.some(({ sql, values }) => sql.includes('FOR UPDATE') && values[0] === '6'));
  assert.match(changed(db)[0].sql, /DELETE FROM public.vaitroquyenhan WHERE ma_vai_tro = \$1/);
  assert.deepEqual(changed(db)[1].values, ['6', '10', '2']);
  for (const options of [{ outside: true }, { targetPermissions: ['unheld-permission'] }, { selectedPermissions: ['unheld-permission'] }]) {
    const other = fixture(options); await assert.rejects(other.service.replacePermissions(actor, '6', { permission_ids: ['10'] }), (error) => error.status === 403); assert.equal(changed(other).length, 0);
  }
  await assert.rejects(fixture().service.replacePermissions(actor, '3', { permission_ids: [] }), (error) => error.status === 403);
  await assert.rejects(fixture().service.replacePermissions(actor, '6', { permission_ids: ['10', '10'] }), (error) => error.status === 400);
});
test('new roles initially have no permissions and failures always roll back', async () => {
  const db = fixture(); assert.deepEqual(await db.service.createRole(actor, { ten_vai_tro: 'synthetic', ten_hien_thi: 'Synthetic' }), { role_id: '44' }); assert.equal(changed(db).length, 1);
  const failed = fixture({ fail: 'INSERT INTO public.taikhoan' });
  await assert.rejects(failed.service.createStaff(actor, { username: 'synthetic', password: 'synthetic-password', full_name: 'Synthetic Staff', phone: '0000000000', role_id: '6' }), (error) => error.status === 400);
  assert.equal(failed.calls.at(-2).sql, 'ROLLBACK');
});

test('Task 5: staff-only createStaff rejects patientRoleId when allowPatientCreate=false and updateAccount rejects assigning patientRoleId to staff', async () => {
  const { createAdministrationWriteService } = require('../src/modules/administration/administration-write.service');
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('FOR SHARE OF a, nv')) return { rows: [{ account_id: '1', person_id: '2', role_id: '3', branch_id: '9' }] };
      if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
      if (sql.startsWith('SELECT q.ma_quyen_han')) return { rows: actor.permissions.map((name, i) => ({ id: String(i + 1), name })) };
      if (sql.includes('FOR UPDATE OF a')) return { rows: [{ account_id: '4', person_id: '5', role_id: '6', is_patient: false }] };
      return { rows: [] };
    },
    release() {},
  };
  const pool = { async connect() { return client; } };
  const staffOnlyService = createAdministrationWriteService(pool, {
    hashPassword: async () => '$2b$12$synthetic',
    patientRoleId: '4',
    allowPatientCreate: false,
  });
  await assert.rejects(
    staffOnlyService.createStaff(actor, { username: 'pat_via_staff', password: 'secret-password', full_name: 'Nope', phone: '0912345678', role_id: '4' }),
    (error) => error.status === 400 && error.code === '2003',
  );
  await assert.rejects(
    staffOnlyService.updateAccount(actor, '4', { role_id: '4' }),
    (error) => error.status === 400 && error.code === '2003',
  );
  assert.equal(calls.some((c) => c.sql.startsWith('INSERT') || c.sql.startsWith('UPDATE')), false);
});

test('S1-07: roleHasOtherScope ignores patient-only accounts (JOIN nhanvien) and admin role can manage shared multi-branch roles under grantable()', async () => {
  const { createAdministrationWriteRepository } = require('../src/modules/administration/administration-write.repository');
  const sqlSeen = [];
  const repo = createAdministrationWriteRepository({
    async query(sql, values) {
      sqlSeen.push({ sql, values });
      return { rows: [{ outside_scope: false }] };
    },
  });
  assert.equal(await repo.roleHasOtherScope('4', '9'), false);
  assert.doesNotMatch(sqlSeen[0].sql, /LEFT\s+JOIN\s+public\.nhanvien/i);
  assert.match(sqlSeen[0].sql, /JOIN\s+public\.nhanvien/i);

  // Admin actor managing a shared multi-branch role (#2 or #4) succeeds when grantable(), while non-admin fails and self-role still fails
  const makePool = (actorRoleName, { outside = true, targetPerms = ['manage_clinical'] } = {}) => {
    const queries = [];
    const client = {
      async query(sql, values) {
        queries.push({ sql, values });
        if (sql.includes('FOR SHARE OF a, nv')) {
          assert.match(sql, /ten_vai_tro\s+AS\s+role_name/i);
          return { rows: [{ account_id: '1', person_id: '2', role_id: '1', branch_id: '9', role_name: actorRoleName }] };
        }
        if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0] }] };
        if (sql.startsWith('SELECT q.ma_quyen_han')) {
          const list = values[0] === '1' ? ['manage_users', 'manage_clinical'] : targetPerms;
          return { rows: list.map((name, i) => ({ id: String(i + 10), name })) };
        }
        if (sql.includes('AS outside_scope')) return { rows: [{ outside_scope: outside }] };
        if (sql.startsWith('SELECT ma_quyen_han')) return { rows: [{ id: '10', name: 'manage_clinical' }] };
        return { rows: [], rowCount: 1 };
      },
      release() {},
    };
    return { queries, pool: { async connect() { return client; } } };
  };

  const adminActor = { account_id: '1', staff_id: '2', role_id: '1', role_name: 'admin', permissions: ['manage_users', 'manage_clinical'] };
  const adminDb = makePool('admin', { outside: true });
  const adminSvc = createAdministrationWriteService(adminDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  assert.deepEqual(await adminSvc.replacePermissions(adminActor, '4', { permission_ids: ['10'] }), { role_id: '4' });
  assert.deepEqual(await adminSvc.updateRoleSessionPolicy(adminActor, '4', { refresh_ttl_days: 7, absolute_ttl_days: 30 }), { role_id: '4', refresh_ttl_days: 7, absolute_ttl_days: 30 });
  // Admin still cannot edit own role or escalate beyond held permissions
  await assert.rejects(adminSvc.replacePermissions(adminActor, '1', { permission_ids: ['10'] }), { status: 403 });
  const escalationDb = makePool('admin', { outside: true, targetPerms: ['unheld'] });
  const escalationSvc = createAdministrationWriteService(escalationDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(escalationSvc.updateRoleSessionPolicy(adminActor, '2', { refresh_ttl_days: 7, absolute_ttl_days: 30 }), { status: 403 });

  // Non-admin role still blocked on outside_scope
  const nonAdminDb = makePool('branch_manager', { outside: true });
  const nonAdminSvc = createAdministrationWriteService(nonAdminDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(nonAdminSvc.replacePermissions(adminActor, '4', { permission_ids: ['10'] }), { status: 403 });
});

test('S2-03: admin (role_name === admin) is strictly own-branch scoped on staff writes and cannot transfer branches', async () => {
  const { createAdministrationWriteRepository } = require('../src/modules/administration/administration-write.repository');
  const makeBranchPool = (actorRoleName) => {
    const queries = [];
    const accounts = new Map([
      ['1', { account_id: '1', person_id: '2', role_id: '1', is_patient: false, branch_id: '9' }],
      ['66', { account_id: '66', person_id: '55', role_id: '2', is_patient: false, branch_id: '9' }],
      ['77', { account_id: '77', person_id: '75', role_id: '2', is_patient: false, branch_id: '12' }],
    ]);
    const client = {
      async query(sql, values) {
        queries.push({ sql, values });
        if (sql.includes('FOR SHARE OF a, nv')) {
          return { rows: [{ account_id: '1', person_id: '2', role_id: '1', branch_id: '9', role_name: actorRoleName }] };
        }
        if (sql.startsWith('SELECT ma_vai_tro')) return { rows: [{ id: values[0], name: 'bac_si' }] };
        if (sql.startsWith('SELECT q.ma_quyen_han')) {
          const list = values[0] === '1' ? ['manage_users', 'manage_clinical'] : ['manage_clinical'];
          return { rows: list.map((name, i) => ({ id: String(i + 10), name })) };
        }
        if (sql.includes('FROM public.khoaphong')) {
          return { rows: values[1] === '9' ? [{ id: values[0] }] : [] };
        }
        if (sql.includes('INSERT INTO public.nguoi')) return { rows: [{ id: '55' }] };
        if (sql.includes('INSERT INTO public.taikhoan')) return { rows: [{ account_id: '66' }] };
        if (sql.includes('FOR UPDATE OF a')) {
          if (!sql.includes('nv.ma_chi_nhanh = $2')) return { rows: [] };
          const row = accounts.get(String(values[0]));
          return { rows: row && row.branch_id === String(values[1]) ? [row] : [] };
        }
        if (sql.startsWith('UPDATE public.nhanvien')) {
          if (sql.includes('RETURNING ma_nhan_vien')) {
            return { rows: [{ ma_nhan_vien: String(values[2]) }], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 1 };
      },
      release() {},
    };
    return { queries, pool: { async connect() { return client; } } };
  };
  const mutations = (db) => db.queries.filter(({ sql }) => /^(INSERT|UPDATE|DELETE)/.test(sql));

  const adminPrincipal = { account_id: '1', staff_id: '2', role_id: '1', branch_id: '9', role_name: 'admin', permissions: ['manage_users', 'manage_clinical'] };

  // Cross-branch createStaff rejected with 403/3101 and no INSERT
  const crossCreateDb = makeBranchPool('admin');
  const crossCreateSvc = createAdministrationWriteService(crossCreateDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(crossCreateSvc.createStaff(adminPrincipal, {
    full_name: 'Dr Branch 12', username: 'dr_b12', password: 'valid-password-123', phone: '0912345678', role_id: '2', branch_id: '12',
  }), { status: 403, code: '3101' });
  assert.equal(mutations(crossCreateDb).length, 0);

  // assignStaff on self or another staff account with branch_id !== actor.branch_id -> 403/3101
  const selfTransferDb = makeBranchPool('admin');
  const selfTransferSvc = createAdministrationWriteService(selfTransferDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(selfTransferSvc.assignStaff(adminPrincipal, '1', { branch_id: '12', department_id: '30', room_id: null }), { status: 403, code: '3101' });
  await assert.rejects(selfTransferSvc.assignStaff(adminPrincipal, '66', { branch_id: '12', department_id: '30', room_id: null }), { status: 403, code: '3101' });
  assert.equal(mutations(selfTransferDb).length, 0);

  // assignStaff on out-of-branch staff without branch_id -> 404/3007
  const crossAssignDb = makeBranchPool('admin');
  const crossAssignSvc = createAdministrationWriteService(crossAssignDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(crossAssignSvc.assignStaff(adminPrincipal, '77', { department_id: '30', room_id: null }), { status: 404, code: '3007' });
  assert.equal(mutations(crossAssignDb).length, 0);

  // updateAccount and deleteAccount on out-of-branch staff -> 404/3007
  const crossUpdateDb = makeBranchPool('admin');
  const crossUpdateSvc = createAdministrationWriteService(crossUpdateDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(crossUpdateSvc.updateAccount(adminPrincipal, '77', { full_name: 'Dr Branch 12 Updated' }), { status: 404, code: '3007' });
  await assert.rejects(crossUpdateSvc.deleteAccount(adminPrincipal, '77'), { status: 404, code: '3007' });
  assert.equal(mutations(crossUpdateDb).length, 0);

  // Same-branch createStaff, assignStaff (never sets ma_chi_nhanh), updateAccount, deleteAccount succeed
  const okDb = makeBranchPool('admin');
  const okSvc = createAdministrationWriteService(okDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  const created = await okSvc.createStaff(adminPrincipal, {
    full_name: 'Dr Branch 9', username: 'dr_b9', password: 'valid-password-123', phone: '0912345678', role_id: '2', branch_id: '9',
  });
  assert.equal(created.account_id, '66');
  const nvInsert = okDb.queries.find((q) => q.sql.includes('INSERT INTO public.nhanvien'));
  assert.deepEqual(nvInsert.values, ['55', '9']);

  const assigned = await okSvc.assignStaff(adminPrincipal, '66', { department_id: '30', room_id: null });
  assert.deepEqual(assigned, { user_id: '66', branch_id: '9', department_id: '30', room_id: null });
  const nvUpdate = okDb.queries.find((q) => q.sql.startsWith('UPDATE public.nhanvien'));
  assert.equal(
    nvUpdate.sql,
    'UPDATE public.nhanvien SET ma_khoa_phong = $1, ma_phong_kham = $2 WHERE ma_nhan_vien = $3 AND ma_chi_nhanh = $4 RETURNING ma_nhan_vien',
  );
  assert.doesNotMatch(nvUpdate.sql, /SET[^W]*ma_chi_nhanh/i);
  assert.deepEqual(nvUpdate.values, ['30', null, '55', '9']);

  assert.deepEqual(await okSvc.updateAccount(adminPrincipal, '66', { full_name: 'Dr Branch 9 Updated' }), { account_id: '66' });
  assert.deepEqual(await okSvc.deleteAccount(adminPrincipal, '66'), {});

  // Repository account() always enforces nv.ma_chi_nhanh = $2, and assignStaff() throws 404/3007 when 0 rows updated
  const repoCalls = [];
  const repo = createAdministrationWriteRepository({
    async query(sql, values) {
      repoCalls.push({ sql, values });
      return { rows: [] };
    },
  });
  assert.equal(await repo.account('77', '9', { anyBranch: true }), null);
  assert.match(repoCalls[0].sql, /nv\.ma_chi_nhanh = \$2/);
  assert.deepEqual(repoCalls[0].values, ['77', '9']);
  await assert.rejects(repo.assignStaff('75', '9', '30', null), { status: 404, code: '3007' });

  // Non-admin still rejected on cross-branch create/assign
  const mgrPrincipal = { account_id: '1', staff_id: '2', role_id: '1', branch_id: '9', role_name: 'branch_manager', permissions: ['manage_users', 'manage_clinical'] };
  const mgrDb = makeBranchPool('branch_manager');
  const mgrSvc = createAdministrationWriteService(mgrDb.pool, { hashPassword: async () => '$2b$12$synthetic' });
  await assert.rejects(mgrSvc.createStaff(mgrPrincipal, {
    full_name: 'Dr Branch 12', username: 'dr_b12', password: 'valid-password-123', phone: '0912345678', role_id: '2', branch_id: '12',
  }), { status: 403, code: '3101' });
  await assert.rejects(mgrSvc.assignStaff(mgrPrincipal, '66', { branch_id: '12', department_id: '30', room_id: null }), { status: 403, code: '3101' });
});

test('S2-04: role name benh_nhan is detected as patient role even when patientRoleId env is null', async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (sql.includes('FOR SHARE OF a, nv')) {
        return { rows: [{ account_id: '1', person_id: '2', role_id: '1', branch_id: '9', role_name: 'admin' }] };
      }
      if (sql.startsWith('SELECT ma_vai_tro')) {
        return { rows: [{ id: values[0], name: values[0] === '4' ? 'benh_nhan' : 'bac_si' }] };
      }
      if (sql.startsWith('SELECT q.ma_quyen_han')) {
        return { rows: [{ id: '1', name: 'manage_users' }] };
      }
      if (sql.includes('INSERT INTO public.nguoi')) return { rows: [{ id: '88' }] };
      if (sql.includes('INSERT INTO public.taikhoan')) return { rows: [{ account_id: '99' }] };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const pool = { async connect() { return client; } };
  const adminPrincipal = { account_id: '1', staff_id: '2', role_id: '1', branch_id: '9', role_name: 'admin', permissions: ['manage_users'] };
  const staffOnlySvc = createAdministrationWriteService(pool, { hashPassword: async () => '$2b$12$synthetic', patientRoleId: null, allowPatientCreate: false });
  await assert.rejects(staffOnlySvc.createStaff(adminPrincipal, {
    full_name: 'BN 1', username: '0912345678', password: 'valid-password-123', phone: '0912345678', role_id: '4',
  }), { status: 400, code: '2003' });

  const sheetSvc = createAdministrationWriteService(pool, { hashPassword: async () => '$2b$12$synthetic', patientRoleId: null, allowPatientCreate: true });
  await sheetSvc.createStaff(adminPrincipal, {
    full_name: 'BN 1', username: '0912345678', password: 'valid-password-123', phone: '0912345678', role_id: '4',
  });
  assert.ok(queries.some((q) => q.sql.includes('INSERT INTO public.benhnhan')));
  assert.ok(!queries.some((q) => q.sql.includes('INSERT INTO public.nhanvien')));
});

test('S3-06: deleteRole blocks core roles, own role, assigned roles (409), and deletes unused custom roles', async () => {
  function makeRolePool({ roleName = 'custom_role', roleFound = true, hasAccounts = false } = {}) {
    const queries = [];
    const client = {
      async query(sql, values) {
        queries.push({ sql, values });
        if (sql.includes('FOR SHARE OF a, nv')) {
          return { rows: [{ account_id: '1', person_id: '2', role_id: '1', branch_id: '9', role_name: 'admin' }] };
        }
        if (sql.startsWith('SELECT ma_vai_tro')) {
          if (values[0] === '1') return { rows: [{ id: '1', name: 'admin' }] };
          return { rows: roleFound ? [{ id: values[0], name: roleName }] : [] };
        }
        if (sql.startsWith('SELECT q.ma_quyen_han')) {
          return { rows: [{ id: '1', name: 'manage_users_v2' }] };
        }
        if (sql.includes('FROM public.taikhoan WHERE ma_vai_tro')) {
          return { rows: [{ used: hasAccounts }] };
        }
        return { rows: [], rowCount: 1 };
      },
      release() {},
    };
    return { queries, pool: { async connect() { return client; } } };
  }
  const adminPrincipal = { account_id: '1', staff_id: '2', role_id: '1', branch_id: '9', role_name: 'admin', permissions: ['manage_users_v2'] };

  // Own role -> 403
  await assert.rejects(createAdministrationWriteService(makeRolePool().pool).deleteRole(adminPrincipal, '1'), { status: 403, code: '3101' });
  // Configured patientRoleId even with custom role name -> 403
  await assert.rejects(
    createAdministrationWriteService(makeRolePool({ roleName: 'custom_patient' }).pool, { patientRoleId: '40' }).deleteRole(adminPrincipal, '40'),
    { status: 403, code: '3101' },
  );
  // Core role (bac_si) -> 403
  await assert.rejects(createAdministrationWriteService(makeRolePool({ roleName: 'bac_si' }).pool).deleteRole(adminPrincipal, '2'), { status: 403, code: '3101' });
  // Missing role -> 404
  await assert.rejects(createAdministrationWriteService(makeRolePool({ roleFound: false }).pool).deleteRole(adminPrincipal, '99'), { status: 404 });
  // Assigned role -> 409
  await assert.rejects(createAdministrationWriteService(makeRolePool({ hasAccounts: true }).pool).deleteRole(adminPrincipal, '15'), { status: 409, code: '2003' });
  // Unused custom role -> 200
  const okDb = makeRolePool({ roleName: 'custom_qa_role', hasAccounts: false });
  const result = await createAdministrationWriteService(okDb.pool).deleteRole(adminPrincipal, '15');
  assert.deepEqual(result, { role_id: '15', deleted: true });
  assert.ok(okDb.queries.some((q) => q.sql.includes('DELETE FROM public.vaitroquyenhan')));
  assert.ok(okDb.queries.some((q) => q.sql.includes('DELETE FROM public.vaitro')));
});
