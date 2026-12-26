const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app/app');
const { DEFAULT_ACTION_PERMISSIONS } = require('../src/config/auth');
const { DUMMY_BCRYPT_HASH } = require('../src/shared/password-policy');
const { publicCode: pc } = require('../src/shared/response-codes');

const JWT_SECRET = 'phase2-sessions-devices-role-policy-secret-32c';

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); });
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function makeAccount({
  accountId = '20',
  personId = '7',
  username = 'admin.cs1',
  roleId = '3',
  staffId = '7',
  branchId = '9',
  patientId = null,
  permissions = ['manage_users_v2', 'manage_clinical', 'manage_medical_records'],
} = {}) {
  return {
    account_id: accountId,
    person_id: personId,
    username,
    password_hash: DUMMY_BCRYPT_HASH,
    is_active: true,
    role_id: roleId,
    full_name: 'Quản trị Cơ sở 1',
    phone: '0908887766',
    birth_date: '1988-01-01',
    gender: 'Nam',
    avatar_path: null,
    staff_id: staffId,
    branch_id: branchId,
    department_id: '10',
    room_id: null,
    patient_id: patientId,
    permissions,
  };
}

async function loginAs(base, username) {
  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'SyntheticPassword1!' }),
  });
  assert.equal(res.status, 200);
  return (await res.json()).data.token;
}

test('GET & DELETE /api/v1/auth/sessions list own active sessions (even when writes disabled), mark is_current from req.sessionId, and revoke with MAT_THIET_BI + signed_out_current', async (t) => {
  const patient = makeAccount({
    accountId: '30',
    personId: '11',
    username: 'bn.hoa',
    roleId: '4',
    staffId: null,
    branchId: null,
    patientId: '11',
    permissions: [],
  });
  const revokeCalls = [];

  const makePool = () => ({
    async query(sql, values = []) {
      if (sql.includes('FROM public.taikhoan a')) return { rows: [patient] };
      if (/FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) return { rows: [{ is_active: true, password_hash: DUMMY_BCRYPT_HASH }] };
      if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '501', revoked_others: 0 }] };
      if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: true }] };
      if (sql.includes('FROM public.v_phiendangnhap_hieu_luc')) {
        return {
          rows: [
            {
              session_id: '501',
              platform: 'WEB',
              device_name: 'Chrome on Windows',
              last_ip: '127.0.0.1',
              created_at: '2026-12-18T01:00:00Z',
              last_active_at: '2026-12-18T02:00:00Z',
              expires_at: '2027-03-18T01:00:00Z',
            },
            {
              session_id: '499',
              platform: 'ANDROID',
              device_name: 'Pixel 8',
              last_ip: '10.0.0.5',
              created_at: '2026-12-10T01:00:00Z',
              last_active_at: '2026-12-15T02:00:00Z',
              expires_at: '2027-03-10T01:00:00Z',
            },
          ],
        };
      }
      if (sql.includes('fn_thu_hoi_phien')) {
        revokeCalls.push(values);
        const targetSid = String(values[0]);
        return { rows: [{ revoked: targetSid === '501' || targetSid === '499' }] };
      }
      return { rows: [] };
    },
    async connect() {
      return { query: this.query.bind(this), release() {} };
    },
  });

  // 1. Read-only mode: GET /auth/sessions works, DELETE /auth/sessions/:id is blocked by write-policy
  const readOnlyApp = createApp({
    pool: makePool(),
    databaseWriteEnabled: false,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const baseRo = await serve(t, readOnlyApp);
  const tokenRo = await loginAs(baseRo, 'bn.hoa');

  const listRes = await fetch(`${baseRo}/api/v1/auth/sessions`, {
    headers: { Authorization: `Bearer ${tokenRo}` },
  });
  assert.equal(listRes.status, 200);
  const listBody = await listRes.json();
  assert.equal(listBody.data.items.length, 2);
  assert.equal(listBody.data.items[0].session_id, '501');
  assert.equal(listBody.data.items[0].is_current, true);
  assert.equal(listBody.data.items[1].session_id, '499');
  assert.equal(listBody.data.items[1].is_current, false);

  const blockedDel = await fetch(`${baseRo}/api/v1/auth/sessions/499`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenRo}` },
  });
  assert.equal(blockedDel.status, 403);

  // 2. Writable mode: revoking another session -> signed_out_current: false; revoking current -> signed_out_current: true; missing -> 404 (9992)
  const writableApp = createApp({
    pool: makePool(),
    databaseWriteEnabled: true,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const baseRw = await serve(t, writableApp);
  const tokenRw = await loginAs(baseRw, 'bn.hoa');

  const delOther = await fetch(`${baseRw}/api/v1/auth/sessions/499`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenRw}` },
  });
  assert.equal(delOther.status, 200);
  assert.deepEqual((await delOther.json()).data, { revoked: true, signed_out_current: false });
  assert.deepEqual(revokeCalls[0], ['499', '30', 'MAT_THIET_BI', '11']);

  const delCurrent = await fetch(`${baseRw}/api/v1/auth/sessions/501`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenRw}` },
  });
  assert.equal(delCurrent.status, 200);
  assert.deepEqual((await delCurrent.json()).data, { revoked: true, signed_out_current: true });

  const delMissing = await fetch(`${baseRw}/api/v1/auth/sessions/99999`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenRw}` },
  });
  assert.equal(delMissing.status, 404);
  assert.equal((await delMissing.json()).code, '9992');
});

test('GET & DELETE /api/v1/notifications/devices mask push tokens from v_thietbinhanthongbao_hieu_luc, deactivate own device with NGUOI_DUNG_TAT, and enforce ownership before /:id route', async (t) => {
  const user = makeAccount({ accountId: '20', personId: '7', username: 'bs.bao' });
  const RAW_SECRET_TOKEN = 'fcm_super_secret_push_token_value_998877665544332211';
  const executedUpdates = [];

  const pool = {
    async query(sql, values = []) {
      if (sql.includes('FROM public.taikhoan a')) return { rows: [user] };
      if (/FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) return { rows: [{ is_active: true, password_hash: DUMMY_BCRYPT_HASH }] };
      if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '501', revoked_others: 0 }] };
      if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: true }] };
      if (sql.includes('FROM public.v_thietbinhanthongbao_hieu_luc')) {
        return {
          rows: [{
            device_id: '81',
            app_code: 'MAYDAY_WEB',
            provider: 'WEB_PUSH',
            platform: 'WEB',
            session_id: '501',
            token: RAW_SECRET_TOKEN,
            metadata: { browser: 'Chrome 131' },
          }],
        };
      }
      if (sql.includes('FROM public.thietbinhanthongbao') && sql.includes('SELECT')) {
        const devId = String(values[0]);
        if (devId === '81') return { rows: [{ account_id: '20' }] };
        if (devId === '82') return { rows: [{ account_id: '99' }] };
        return { rows: [] };
      }
      if (sql.startsWith('UPDATE public.thietbinhanthongbao')) {
        executedUpdates.push({ sql, values });
        return { rowCount: 1, rows: [] };
      }
      return { rows: [] };
    },
    async connect() {
      return { query: this.query.bind(this), release() {} };
    },
  };

  const app = createApp({
    pool,
    databaseWriteEnabled: true,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const base = await serve(t, app);
  const token = await loginAs(base, 'bs.bao');

  // 1. GET /notifications/devices masks token and never leaks RAW_SECRET_TOKEN
  const listRes = await fetch(`${base}/api/v1/notifications/devices`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(listRes.status, 200);
  const rawJsonText = await listRes.text();
  assert.equal(rawJsonText.includes(RAW_SECRET_TOKEN), false);
  const listBody = JSON.parse(rawJsonText);
  assert.equal(listBody.data.items.length, 1);
  assert.equal(listBody.data.items[0].device_id, '81');
  assert.match(listBody.data.items[0].token_preview, /^fcm_su\.\.\.2211$/);
  assert.equal(Object.hasOwn(listBody.data.items[0], 'token'), false);

  // 2. DELETE /notifications/devices/:deviceId on another user's device -> 404 (9102 anti-enumeration, S3-#4 Option A)
  const otherRes = await fetch(`${base}/api/v1/notifications/devices/82`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(otherRes.status, 404);
  assert.equal((await otherRes.json()).code, pc('9102'));
  assert.equal(executedUpdates.length, 0);

  // 3. DELETE /notifications/devices/:deviceId on missing device -> 404 (9992)
  const missRes = await fetch(`${base}/api/v1/notifications/devices/999`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(missRes.status, 404);
  assert.equal((await missRes.json()).code, pc('9102'));

  // 4. DELETE /notifications/devices/:deviceId on own device -> sets ly_do_vo_hieu = 'NGUOI_DUNG_TAT'
  const okDel = await fetch(`${base}/api/v1/notifications/devices/81`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(okDel.status, 200);
  assert.equal(executedUpdates.length, 1);
  assert.match(executedUpdates[0].sql, /NGUOI_DUNG_TAT/);
});

test('GET /api/v1/admin/roles exposes session TTL columns and PATCH /api/v1/admin/roles/:id/session-policy enforces bounds, own-role block, roleHasOtherScope, and grantable subset permissions', async (t) => {
  const admin = makeAccount({
    accountId: '20',
    personId: '7',
    username: 'admin.cs1',
    roleId: '3',
    staffId: '7',
    branchId: '9',
    permissions: ['manage_users_v2', 'manage_clinical'],
  });

  let targetOutsideScope = false;
  let targetRolePermissions = ['manage_clinical'];
  let targetRoleExists = true;
  const roleUpdates = [];

  const queryHandler = async (sql, values = []) => {
    if (sql.includes('FROM public.taikhoan a') && sql.includes('password_hash')) return { rows: [admin] };
    if (/FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) return { rows: [{ is_active: true, password_hash: DUMMY_BCRYPT_HASH }] };
    if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '501', revoked_others: 0 }] };
    if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: true }] };
    if (sql.startsWith('SELECT count(*)::text AS total FROM public.vaitro')) {
      return { rows: [{ total: '1' }] };
    }
    if (sql.includes('FROM public.vaitro ORDER BY')) {
      return {
        rows: [{
          ma_vai_tro: '6',
          ten_vai_tro: 'bac_si_cs1',
          ten_hien_thi: 'Bác sĩ Cơ sở 1',
          thoi_han_refresh_token: '14 days',
          han_tuyet_doi_phien: '60 days',
          refresh_ttl_seconds: '1209600',
          absolute_ttl_seconds: '5184000',
        }],
      };
    }
    if (sql.includes('FOR SHARE OF a, nv')) {
      return { rows: [{ account_id: '20', person_id: '7', role_id: '3', branch_id: '9' }] };
    }
    if (sql.startsWith('SELECT ma_vai_tro::text AS id') && sql.includes('FROM public.vaitro')) {
      const requestedRoleId = String(values[0]);
      if (requestedRoleId !== '3' && !targetRoleExists) return { rows: [] };
      return { rows: [{ id: requestedRoleId }] };
    }
    if (sql.includes('FROM public.vaitroquyenhan vq JOIN public.quyenhan q')) {
      const roleId = String(values[0]);
      const names = roleId === '3' ? ['manage_users_v2', 'manage_clinical'] : targetRolePermissions;
      return { rows: names.map((name, idx) => ({ id: String(idx + 1), name })) };
    }
    if (sql.includes('AS outside_scope')) {
      return { rows: [{ outside_scope: targetOutsideScope }] };
    }
    if (sql.startsWith('UPDATE public.vaitro')) {
      roleUpdates.push({ sql, values });
      return { rows: [] };
    }
    return { rows: [] };
  };

  const pool = {
    query: queryHandler,
    async connect() {
      return { query: queryHandler, release() {} };
    },
  };

  const app = createApp({
    pool,
    databaseWriteEnabled: true,
    authConfig: {
      jwtSecret: JWT_SECRET,
      actionPermissions: DEFAULT_ACTION_PERMISSIONS,
      passwordVerifier: async () => true,
    },
    logger() {},
  });
  const base = await serve(t, app);
  const token = await loginAs(base, 'admin.cs1');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 1. GET /admin/roles returns TTL columns
  const rolesRes = await fetch(`${base}/api/v1/admin/roles`, { headers });
  assert.equal(rolesRes.status, 200);
  const rolesJson = await rolesRes.json();
  assert.ok(rolesJson.data.items[0].thoi_han_refresh_token);
  assert.equal(rolesJson.data.items[0].refresh_ttl_seconds, '1209600');

  // 2. Validation bounds: 1 <= refresh_ttl_days <= absolute_ttl_days <= 365
  for (const badBody of [
    { refresh_ttl_days: 0, absolute_ttl_days: 30 },
    { refresh_ttl_days: 45, absolute_ttl_days: 30 },
    { refresh_ttl_days: 30, absolute_ttl_days: 400 },
    { refresh_ttl_days: '14', absolute_ttl_days: 30 },
  ]) {
    const r = await fetch(`${base}/api/v1/admin/roles/6/session-policy`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(badBody),
    });
    assert.equal(r.status, 400);
  }

  // 3. Review Focus #2a: Modifying own role (roleId === '3') -> 403 (1009)
  const ownRes = await fetch(`${base}/api/v1/admin/roles/3/session-policy`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ refresh_ttl_days: 14, absolute_ttl_days: 60 }),
  });
  assert.equal(ownRes.status, 403);
  assert.equal((await ownRes.json()).code, pc('3101'));

  // 4. Review Focus #2b: Modifying global/cross-branch role (roleHasOtherScope === true) -> 403 (1009)
  targetOutsideScope = true;
  const globalRes = await fetch(`${base}/api/v1/admin/roles/6/session-policy`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ refresh_ttl_days: 14, absolute_ttl_days: 60 }),
  });
  assert.equal(globalRes.status, 403);
  targetOutsideScope = false;

  // 5. Review Focus #2c: Modifying role with superset permission outside caller's grantable set -> 403 (1009)
  targetRolePermissions = ['manage_clinical', 'super_root_only'];
  const supersetRes = await fetch(`${base}/api/v1/admin/roles/6/session-policy`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ refresh_ttl_days: 14, absolute_ttl_days: 60 }),
  });
  assert.equal(supersetRes.status, 403);
  targetRolePermissions = ['manage_clinical'];

  // 6. Missing role -> 404 (9992)
  targetRoleExists = false;
  const missingRes = await fetch(`${base}/api/v1/admin/roles/999/session-policy`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ refresh_ttl_days: 14, absolute_ttl_days: 60 }),
  });
  assert.equal(missingRes.status, 404);
  targetRoleExists = true;
  assert.equal(roleUpdates.length, 0);

  // 7. Valid branch-local subset role update -> 200 & make_interval SQL
  const okRes = await fetch(`${base}/api/v1/admin/roles/6/session-policy`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ refresh_ttl_days: 14, absolute_ttl_days: 60 }),
  });
  assert.equal(okRes.status, 200);
  assert.deepEqual((await okRes.json()).data, {
    role_id: '6',
    refresh_ttl_days: 14,
    absolute_ttl_days: 60,
  });
  assert.equal(roleUpdates.length, 1);
  assert.match(roleUpdates[0].sql, /make_interval\(days => \$2::int\)/);
  assert.deepEqual(roleUpdates[0].values, ['6', 14, 60]);
});
