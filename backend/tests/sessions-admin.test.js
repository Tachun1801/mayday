const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createSessionAdminService } = require('../src/modules/administration/sheet-sessions.service');
const { createSheetAdminRouters } = require('../src/modules/administration/sheet-admin.routes');
const { createSessionCleanup } = require('../src/modules/auth/session-cleanup');
const { readConfig } = require('../src/config/env');
const { DEFAULT_ACTION_PERMISSIONS } = require('../src/config/auth');
const { errorHandler } = require('../src/shared/http');

function fakePool({ visible = true, revokeThrows = null, oneRevoked = true, rolePerms = { '1': ['manage_users_v2', 'manage_clinical', 'THU_HOI_PHIEN_DANG_NHAP'], '2': ['manage_clinical'] }, targetRoleId = '2' } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (/fn_thu_hoi_moi_phien/.test(sql)) { if (revokeThrows) throw revokeThrows; return { rows: [{ revoked: 2 }] }; }
      if (/fn_thu_hoi_phien/.test(sql)) { if (revokeThrows) throw revokeThrows; return { rows: [{ revoked: oneRevoked }] }; }
      if (/v_phiendangnhap_hieu_luc/.test(sql)) return { rows: [{ session_id: '5', platform: 'WEB', device_name: null, last_ip: '203.0.113.1', created_at: 'c', last_active_at: 'l', expires_at: 'e' }] };
      if (/FROM public\.vaitroquyenhan/.test(sql)) {
        const list = rolePerms[String(params[0])] || [];
        return { rows: list.map((ten_quyen_han, idx) => ({ ma_quyen_han: String(idx + 1), ten_quyen_han, nhom_quyen: null })) };
      }
      return { rows: visible ? [{ user_id: params[1] ?? params[0], is_patient: false, person_id: '9', role_id: targetRoleId, is_active: true }] : [] };
    },
  };
}
const admin = { account_id: '1', person_id: '30', staff_id: '30', role_id: '1' };

test('admin lists and revokes sessions through the DB functions with reason QUAN_TRI and the caller as revoker', async () => {
  const pool = fakePool();
  const service = createSessionAdminService(pool);
  assert.equal((await service.list(admin, '12'))[0].session_id, '5');
  assert.deepEqual(await service.revokeAll(admin, '12'), { revoked: 2 });
  assert.deepEqual(pool.calls.at(-1).params, ['12', 'QUAN_TRI', '30']);
  assert.deepEqual(await service.revokeOne(admin, '12', '5'), { revoked: 1 });
  assert.deepEqual(pool.calls.at(-1).params, ['5', '12', 'QUAN_TRI', '30']);
});

test('session admin refuses invisible accounts (404/3007), bad ids, unknown sessions, and maps the DB permission exception to 3101', async () => {
  await assert.rejects(createSessionAdminService(fakePool({ visible: false })).revokeAll(admin, '12'), { status: 404, code: '3007' });
  const service = createSessionAdminService(fakePool());
  await assert.rejects(service.revokeOne(admin, '12', 'abc'), { status: 400 });
  await assert.rejects(createSessionAdminService(fakePool({ oneRevoked: false })).revokeOne(admin, '12', '5'), { status: 404, code: null });
  const denied = fakePool({ revokeThrows: Object.assign(new Error('no right'), { code: 'P0001' }) });
  await assert.rejects(createSessionAdminService(denied).revokeAll(admin, '12'), { status: 403, code: '3101' });
  const broken = fakePool({ revokeThrows: Object.assign(new Error('down'), { code: '08006' }) });
  await assert.rejects(createSessionAdminService(broken).revokeAll(admin, '12'), { code: '08006' });
});

test('S2-02: session admin enforces grantable permission subset on non-patient targets and keeps admin lookups within their branch', async () => {
  const manager = { account_id: '2', person_id: '31', staff_id: '31', role_id: '2', role_name: 'branch_manager' };
  const higherTargetPool = fakePool({ targetRoleId: '1' });
  const svc = createSessionAdminService(higherTargetPool);
  await assert.rejects(svc.list(manager, '1'), { status: 403, code: '3101' });
  await assert.rejects(svc.revokeAll(manager, '1'), { status: 403, code: '3101' });
  await assert.rejects(svc.revokeOne(manager, '1', '5'), { status: 403, code: '3101' });

  // The admin role must also use the branch restriction.
  const adminPrincipal = { account_id: '1', person_id: '30', staff_id: '30', role_id: '1', role_name: 'admin' };
  const adminPool = fakePool({ targetRoleId: '2' });
  assert.equal((await createSessionAdminService(adminPool).list(adminPrincipal, '12'))[0].session_id, '5');
  assert.match(adminPool.calls[0].sql, /actor\.ma_chi_nhanh/);
  assert.deepEqual(adminPool.calls[0].params, ['30', '12']);
});

test('HTTP: session routes sit behind the sessions.revoke action and staff-only access', async (t) => {
  const authorized = [];
  const authenticate = (req, _res, next) => { req.auth = req.get('x-test-patient') ? { patient_id: '5' } : admin; next(); };
  const authorize = (action) => (_req, _res, next) => { authorized.push(action); next(); };
  const routers = createSheetAdminRouters({ pool: fakePool(), authenticate, authorize });
  const app = express(); app.use(express.json()); app.use('/users', routers.users); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); t.after(() => new Promise((resolve) => server.close(resolve))); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/users/12/sessions`;
  assert.equal((await (await fetch(base)).json()).data[0].session_id, '5');
  assert.deepEqual(await (await fetch(base, { method: 'DELETE' })).json(), { code: '1000', message: 'OK', data: { revoked: 2 } });
  assert.deepEqual((await (await fetch(`${base}/5`, { method: 'DELETE' })).json()).data, { revoked: 1 });
  assert.deepEqual(authorized, ['sessions.revoke', 'sessions.revoke', 'sessions.revoke']);
  assert.equal((await fetch(base, { headers: { 'x-test-patient': '1' } })).status, 403);
  assert.deepEqual(DEFAULT_ACTION_PERMISSIONS['sessions.revoke'], ['THU_HOI_PHIEN_DANG_NHAP']);
});

test('cleanup job: off by default, calls the DB purge with the retention window, never overlaps, hides error details', async () => {
  const calls = []; const logs = [];
  const logger = { info: (m) => logs.push(['info', m]), error: (m) => logs.push(['error', m]) };
  let release; const gate = new Promise((resolve) => { release = resolve; });
  const pool = { async query(sql, params) { calls.push(params); await gate; return { rows: [{ removed: 3 }] }; } };
  assert.equal(readConfig({}, 'Z:/missing').sessionCleanupIntervalMinutes, 0);
  assert.equal(readConfig({ SESSION_CLEANUP_INTERVAL_MINUTES: '60', SESSION_CLEANUP_RETAIN_DAYS: '14' }, 'Z:/missing').sessionCleanupRetainDays, 14);
  for (const bad of [{ SESSION_CLEANUP_INTERVAL_MINUTES: '-1' }, { SESSION_CLEANUP_INTERVAL_MINUTES: '1441' }, { SESSION_CLEANUP_RETAIN_DAYS: '0' }, { SESSION_CLEANUP_RETAIN_DAYS: 'x' }]) {
    assert.throws(() => readConfig(bad, 'Z:/missing'), /SESSION_CLEANUP/);
  }
  const off = createSessionCleanup({ pool, intervalMinutes: 0, retainDays: 7, logger, setIntervalFn() { assert.fail('must not schedule'); } });
  off.start();
  let scheduled = null;
  const job = createSessionCleanup({ pool, intervalMinutes: 5, retainDays: 7, logger, setIntervalFn: (fn, ms) => { scheduled = { fn, ms }; return { unref() {} }; }, clearIntervalFn() {} });
  const stop = job.start();
  assert.equal(scheduled.ms, 300000);
  const first = job.runOnce();
  assert.equal(await job.runOnce(), null, 'overlapping run is skipped');
  release();
  assert.equal(await first, 3);
  assert.deepEqual(calls, [[7]]);
  assert.deepEqual(logs, [['info', 'Session cleanup removed 3 refresh token(s)']]);
  stop();
  const failing = createSessionCleanup({ pool: { async query() { throw new Error('postgresql://user:secret@host/db'); } }, intervalMinutes: 1, retainDays: 7, logger });
  assert.equal(await failing.runOnce(), null);
  assert.deepEqual(logs.at(-1), ['error', 'Session cleanup failed']);
});
