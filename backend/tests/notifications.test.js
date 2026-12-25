const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createNotificationsRouter } = require('../src/modules/notifications/notifications.routes');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

function setup({ owner = '20', items = [], total = 1, unreadCount = 1, found = true } = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes('fn_dang_ky_thiet_bi')) return { rows: [{ device_id: '77' }] };
    if (sql.includes('fn_danh_dau_doc_tat_ca')) return { rows: [{ marked: 3 }] };
    if (sql.includes('fn_danh_dau_da_doc')) return { rows: [{ updated: true }] };
    if (sql.includes('fn_xoa_thong_bao')) return { rows: [{ deleted: true }] };
    if (sql.includes('SELECT ma_tai_khoan::text AS account_id')) {
      return { rows: found ? [{ account_id: owner, read_at: null }] : [] };
    }
    if (sql.includes('count(*) FILTER')) return { rows: [{ total: String(total), unread_count: String(unreadCount) }] };
    if (sql.includes('FROM public.thongbao')) return { rows: items };
    return { rows: [] };
  };
  const pool = { query: run };
  const authenticate = (req, _res, next) => {
    req.auth = { account_id: req.get('x-account') || '20', person_id: '2' };
    req.sessionId = '99';
    next();
  };
  const app = express();
  app.use(express.json());
  app.use('/notifications', createNotificationsRouter({ pool, authenticate }));
  app.use(errorHandler);
  return { app, calls };
}

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, path, body, account) => fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(account ? { 'x-account': account } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));
}

const pair = (r) => [r.status, r.body.code];

test('register_token validates token (9101), normalizes platform/provider, and binds session', async (t) => {
  const { app, calls } = setup();
  const call = await serve(t, app);
  assert.deepEqual(pair(await call('POST', '/notifications/register_token', {})), [400, pc('9101')]);
  assert.deepEqual(pair(await call('POST', '/notifications/register_token', { fcm_token: '   ' })), [400, pc('9101')]);
  assert.deepEqual(pair(await call('POST', '/notifications/register_token', { fcm_token: 'tok', provider: 'SMS' })), [400, pc('2003')]);
  assert.deepEqual(pair(await call('POST', '/notifications/register_token', { fcm_token: 'tok', unknown: 1 })), [400, pc('2003')]);

  const res = await call('POST', '/notifications/register_token', { fcm_token: 'fcm-abc-123', platform: 'ios' });
  assert.deepEqual([res.status, res.body.code], [201, '1000']);
  assert.equal(res.body.data.device_id, '77');
  assert.equal(res.body.data.platform, 'IOS');
  assert.equal(res.body.data.provider, 'FCM');
  // Sheet token01: `device_type` (lowercase) is accepted; raw fcm_token is replaced by token_preview (S3-#4 Option A).
  const sheet = await call('POST', '/notifications/register_token', { fcm_token: 'fcm-sheet-1', device_type: 'android' });
  assert.deepEqual([sheet.status, sheet.body.code], [201, '1000']);
  assert.deepEqual(
    [sheet.body.data.id, sheet.body.data.user_id, sheet.body.data.token_preview, sheet.body.data.device_type, sheet.body.data.platform],
    ['77', '20', 'fc***-1', 'android', 'ANDROID'],
  );
  assert.equal(Object.hasOwn(sheet.body.data, 'fcm_token'), false);
  assert.ok('created_at' in sheet.body.data && 'updated_at' in sheet.body.data);
  assert.deepEqual(pair(await call('POST', '/notifications/register_token', { fcm_token: 'x', device_type: 'zzz' })), [400, pc('2003')]);
  const fnCall = calls.find((c) => c.sql.includes('fn_dang_ky_thiet_bi'));
  assert.deepEqual(fnCall.values, ['20', 'DRMAYDAY_WEB', 'FCM', 'fcm-abc-123', 'IOS', '99', null]);

  const alias = await call('POST', '/notifications', { token: 'web-push-1', provider: 'WEB_PUSH', platform: 'web' });
  assert.equal(alias.status, 201);
});

test('list notifications returns paginated own inbox and filters unread_only / type', async (t) => {
  const row = {
    id: '10', type: 'DON_THUOC', app_code: 'DRMAYDAY_WEB', title: 'Don thuoc moi',
    content: 'Bac si da ke don', data: { prescription_id: '5' }, read_at: null, created_at: '2026-12-14T10:00:00Z',
  };
  const { app, calls } = setup({ items: [row], total: 1, unreadCount: 1 });
  const call = await serve(t, app);
  const res = await call('GET', '/notifications?unread_only=true&type=DON_THUOC&page=1&limit=10');
  assert.deepEqual([res.status, res.body.code], [200, '1000']);
  assert.equal(res.body.data.total, 1);
  assert.equal(res.body.data.unread_count, 1);
  assert.equal(res.body.data.items[0].is_read, false);
  const listSql = calls.find((c) => c.sql.includes('ORDER BY thoi_diem_tao DESC')).sql;
  assert.match(listSql, /thoi_diem_xoa IS NULL/);
  assert.match(listSql, /thoi_diem_doc IS NULL/);
  assert.deepEqual(pair(await call('GET', '/notifications?unread_only=maybe')), [400, pc('2003')]);
});

test('mark read (/:id/read, /:id, /read-all) and soft delete enforce ownership (3106) and existence (9102)', async (t) => {
  const own = setup({ owner: '20' });
  const call = await serve(t, own.app);
  assert.deepEqual((await call('PUT', '/notifications/10/read')).body.data, { id: '10', is_read: true });
  assert.deepEqual((await call('PUT', '/notifications/10')).body.data, { id: '10', is_read: true });
  assert.deepEqual((await call('PUT', '/notifications/read-all', {})).body.data, { marked_count: 3 });
  assert.deepEqual((await call('DELETE', '/notifications/10')).body.data, {});

  assert.deepEqual(pair(await call('PUT', '/notifications/10/read', undefined, '99')), [404, pc('9102')]);
  assert.deepEqual(pair(await call('DELETE', '/notifications/10', undefined, '99')), [404, pc('9102')]);
  assert.deepEqual(pair(await call('PUT', '/notifications/abc/read')), [400, pc('2003')]);

  const missing = await serve(t, setup({ found: false }).app);
  assert.deepEqual(pair(await missing('PUT', '/notifications/10/read')), [404, pc('9102')]);
  assert.deepEqual(pair(await missing('DELETE', '/notifications/10')), [404, pc('9102')]);
});

test('mark read is idempotent on already-read items and register_token validates null provider & NUL metadata', async () => {
  const { createNotificationsService } = require('../src/modules/notifications/notifications.service');
  const pool = {
    async query(sql) {
      if (sql.includes('SELECT ma_tai_khoan::text AS account_id')) {
        return { rows: [{ account_id: '20', read_at: '2026-12-14T10:00:00Z' }] };
      }
      if (sql.includes('fn_danh_dau_da_doc')) return { rows: [{ updated: false }] };
      if (sql.includes('fn_dang_ky_thiet_bi')) return { rows: [{ device_id: '55' }] };
      return { rows: [] };
    },
  };
  const service = createNotificationsService(pool);
  assert.deepEqual(await service.markRead({ account_id: '20' }, '10'), { id: '10', is_read: true });
  const reg = await service.registerToken({ account_id: '20' }, '1', { token: 'tok', provider: null });
  assert.equal(reg.provider, 'FCM');
  await assert.rejects(
    () => service.registerToken({ account_id: '20' }, '1', { token: 'tok', metadata: { bad: 'a\0b' } }),
    (err) => err.status === 400 && err.code === '2003',
  );
});

test('Task 4: notifications listInput rejects huge page numbers that would overflow PostgreSQL bigint offset', () => {
  const { listInput } = require('../src/modules/notifications/notifications.validation');
  assert.throws(
    () => listInput({ page: '99999999999999999999', limit: '20' }),
    (err) => err.status === 400 && err.code === '2003',
  );
  assert.throws(
    () => listInput({ page: '1000001', limit: '20' }),
    (err) => err.status === 400 && err.code === '2003',
  );
  assert.equal(listInput({ page: '1000000', limit: '20' }).page, 1000000);
});

test('S2-20 & S3-#21: publishPatientNotification fans out with DRMAYDAY_WEB and publishPatientNotificationSafely rolls back savepoint on error', async () => {
  const { publishPatientNotification, publishPatientNotificationSafely } = require('../src/modules/notifications/notifications.publisher');
  const inserts = [];
  const dbOk = {
    async query(sql, values = []) {
      if (sql.includes('FROM public.taikhoan')) return { rows: [{ id: '20' }, { id: '21' }] };
      if (sql.includes('INSERT INTO public.thongbao')) {
        inserts.push(values);
        return { rows: [{ id: String(100 + inserts.length) }] };
      }
      return { rows: [] };
    },
  };
  const res = await publishPatientNotification(dbOk, { patientId: '5', type: 'DON_THUOC', title: 'Đơn mới' });
  assert.equal(inserts.length, 2);
  assert.equal(inserts[0][2], 'DRMAYDAY_WEB');
  assert.deepEqual(res.account_ids, ['20', '21']);

  const txLog = [];
  const dbFail = {
    async query(sql) {
      txLog.push(sql.trim());
      if (sql.includes('FROM public.taikhoan')) return { rows: [{ id: '20' }] };
      if (sql.includes('INSERT INTO public.thongbao')) throw new Error('trigger boom');
      return { rows: [] };
    },
  };
  let caught = null;
  const safeRes = await publishPatientNotificationSafely(
    dbFail,
    { patientId: '5', type: 'HE_THONG', title: 'Test' },
    { onError: (e) => { caught = e; } },
  );
  assert.equal(safeRes, null);
  assert.match(caught?.message || '', /trigger boom/);
  assert.ok(txLog.some((s) => s.includes('SAVEPOINT sp_patient_notif')));
  assert.ok(txLog.some((s) => s.includes('ROLLBACK TO SAVEPOINT sp_patient_notif')));
});
