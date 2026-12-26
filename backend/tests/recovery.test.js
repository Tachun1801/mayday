const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const crypto = require('node:crypto');
const express = require('express');
const { createAuthModule } = require('../src/modules/auth/auth');
const { createTelegramOtpSender } = require('../src/modules/auth/telegram.client');
const { readSmsConfig } = require('../src/config/sms');
const { errorHandler } = require('../src/shared/http');
const { publicCode: pc } = require('../src/shared/response-codes');

function setup({ createResult = { ket_qua: 'OK', recovery_id: '11', kenh: 'SMS', dia_chi_gui: '0912345678' },
  verifyStatus = 'OK', resetStatus = 'OK', smsSender = null, phoneMatches = [{ username: '0912345678' }] } = {}) {
  const calls = [];
  const run = async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes('FROM public.taikhoan a') && sql.includes('n.so_dien_thoai = $1')) return { rows: phoneMatches };
    if (sql.includes('fn_tao_ma_khoi_phuc')) return { rows: [createResult] };
    if (sql.includes('fn_kiem_tra_ma_khoi_phuc')) return { rows: [{ status: verifyStatus }] };
    if (sql.includes('fn_dat_lai_mat_khau')) return { rows: [{ status: resetStatus }] };
    return { rows: [] };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; } };
  const auth = createAuthModule({
    pool,
    jwtSecret: 'test-secret-key-at-least-32-bytes-long-1234',
    actionPermissions: {},
    smsSender,
    otpGenerator: () => '482913',
  });
  const app = express();
  app.use(express.json());
  app.use('/auth', auth.router);
  app.use(errorHandler);
  return { app, calls };
}

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, body) => fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));
}

const pair = (r) => [r.status, r.body.code];

test('sms config fails closed on partial Telegram config and parses phone-to-chat map', () => {
  assert.equal(readSmsConfig({}, 'nonexistent-env-file'), null);
  assert.throws(() => readSmsConfig({ TELEGRAM_BOT_TOKEN: '123:abc' }, 'nonexistent-env-file'));
  const tgCfg = readSmsConfig({ TELEGRAM_BOT_TOKEN: '12345:AAH_test_token_1234567890', TELEGRAM_CHAT_ID: '987654321' }, 'nonexistent-env-file');
  assert.equal(tgCfg.provider, 'telegram');
  assert.equal(tgCfg.chatId, '987654321');
  const tgMapCfg = readSmsConfig({
    TELEGRAM_BOT_TOKEN: '12345:AAH_test_token_1234567890',
    TELEGRAM_CHAT_ID: '987654321',
    TELEGRAM_PHONE_CHAT_MAP: '{"0912345678":"999888777","0988888888":"111222333"}',
  }, 'nonexistent-env-file');
  assert.deepEqual(tgMapCfg.phoneChatMap, { '0912345678': '999888777', '0988888888': '111222333' });
  assert.throws(() => readSmsConfig({ TELEGRAM_BOT_TOKEN: '12345:AAH_test_token_1234567890', TELEGRAM_PHONE_CHAT_MAP: 'not-json' }, 'nonexistent-env-file'));
  assert.throws(() => readSmsConfig({ TELEGRAM_BOT_TOKEN: '12345:AAH_test_token_1234567890', TELEGRAM_PHONE_CHAT_MAP: '{"bad":"123"}' }, 'nonexistent-env-file'));
});

test('forgot-password returns 503 when SMS provider is not configured (never fakes delivery)', async (t) => {
  const { app, calls } = setup({ smsSender: null });
  const post = await serve(t, app);
  const res = await post('/auth/forgot-password', { phone: '0912345678' });
  assert.deepEqual(pair(res), [503, pc('9903')]);
  assert.equal(calls.some((c) => c.sql.includes('fn_tao_ma_khoi_phuc')), false);
});

test('forgot-password hashes OTP with SHA-256, calls fn_tao_ma_khoi_phuc, sends OTP, and rolls back if delivery fails', async (t) => {
  const sent = [];
  const okSender = { async sendOtp(payload) { sent.push(payload); } };
  const ok = setup({ smsSender: okSender });
  const postOk = await serve(t, ok.app);
  const res = await postOk('/auth/forgot-password', { phone: '0912345678' });
  assert.deepEqual([res.status, res.body.code], [200, '1000']);
  assert.deepEqual(res.body.data, { sent: true, channel: 'SMS', expires_in: 300 });
  assert.doesNotMatch(JSON.stringify(res.body), /482913/);
  assert.deepEqual(sent, [{ to: '0912345678', code: '482913' }]);
  const fnCall = ok.calls.find((c) => c.sql.includes('fn_tao_ma_khoi_phuc'));
  const expectedHash = crypto.createHash('sha256').update('482913').digest();
  assert.deepEqual(fnCall.values[1], expectedHash);
  assert.equal(ok.calls.at(-1).sql, 'COMMIT');

  const failingSender = { async sendOtp() { throw new Error('Telegram network down'); } };
  const failed = setup({ smsSender: failingSender });
  const postFail = await serve(t, failed.app);
  assert.deepEqual(pair(await postFail('/auth/forgot-password', { phone: '0912345678' })), [503, pc('9903')]);
  assert.equal(failed.calls.at(-1).sql, 'ROLLBACK');
});

test('S3-#3: forgot-password hides KHONG_TIM_THAY as 200 OK (anti-enumeration), maps cooldown/rate-limit, and validates input', async (t) => {
  let sentCount = 0;
  const sender = { channel: 'TELEGRAM', async sendOtp() { sentCount += 1; } };
  const postNotFound = await serve(t, setup({ smsSender: sender, createResult: { ket_qua: 'KHONG_TIM_THAY' } }).app);
  const hiddenRes = await postNotFound('/auth/forgot-password', { username: 'ghost' });
  assert.deepEqual(pair(hiddenRes), [200, '1000']);
  assert.deepEqual(hiddenRes.body.data, { sent: true, channel: 'TELEGRAM', expires_in: 300 });
  assert.equal(sentCount, 0);

  const postCooldown = await serve(t, setup({ smsSender: sender, createResult: { ket_qua: 'CHO_GUI_LAI' } }).app);
  assert.deepEqual(pair(await postCooldown('/auth/forgot-password', { username: 'user1' })), [429, pc('3101')]);

  const postRate = await serve(t, setup({ smsSender: sender, createResult: { ket_qua: 'QUA_GIOI_HAN' } }).app);
  assert.deepEqual(pair(await postRate('/auth/forgot-password', { username: 'user1' })), [429, pc('3101')]);

  assert.deepEqual(pair(await postNotFound('/auth/forgot-password', {})), [400, pc('2001')]);
  assert.deepEqual(pair(await postNotFound('/auth/forgot-password', { phone: '12345' })), [400, pc('2004')]);
  assert.deepEqual(pair(await postNotFound('/auth/forgot-password', { phone: '0912345678', username: 'user1' })), [400, pc('2003')]);
});

test('verify-otp and reset-password verify SHA-256 hash, map DB statuses, and hash new password with bcrypt', async (t) => {
  const good = setup();
  const post = await serve(t, good.app);
  assert.deepEqual((await post('/auth/verify-otp', { phone: '0912345678', otp: '482913' })).body.data, { valid: true });
  const resetRes = await post('/auth/reset-password', { phone: '0912345678', otp: '482913', new_password: 'NewPassword123', confirm_password: 'NewPassword123' });
  assert.deepEqual([resetRes.status, resetRes.body.code, resetRes.body.data], [200, '1000', { reset: true }]);
  const resetCall = good.calls.find((c) => c.sql.includes('fn_dat_lai_mat_khau'));
  assert.match(resetCall.values[2], /^\$2[aby]\$/);

  assert.deepEqual(pair(await post('/auth/reset-password', { phone: '0912345678', otp: '482913', new_password: 'NewPassword123', confirm_password: 'Mismatch123' })), [400, pc('2003')]);
  assert.deepEqual(pair(await post('/auth/reset-password', { phone: '0912345678', otp: 'bad', new_password: 'NewPassword123' })), [400, pc('3004')]);

  const expired = await serve(t, setup({ verifyStatus: 'HET_HAN', resetStatus: 'HET_HAN' }).app);
  assert.deepEqual(pair(await expired('/auth/verify-otp', { phone: '0912345678', otp: '482913' })), [400, pc('3005')]);
  assert.deepEqual(pair(await expired('/auth/reset-password', { phone: '0912345678', otp: '482913', new_password: 'NewPassword123' })), [400, pc('3005')]);

  const locked = await serve(t, setup({ resetStatus: 'HET_LUOT' }).app);
  assert.deepEqual(pair(await locked('/auth/reset-password', { phone: '0912345678', otp: '482913', new_password: 'NewPassword123' })), [429, pc('3004')]);
});

test('recovery disambiguates changed/shared phones, accepts any 10-digit phone, rejects malformed IP, and guards non-SMS kenh', async (t) => {
  const sender = { async sendOtp() {} };
  const badKenh = setup({ smsSender: sender, createResult: { ket_qua: 'OK', recovery_id: '11', kenh: 'EMAIL', dia_chi_gui: 'a@b.com' } });
  const postEmail = await serve(t, badKenh.app);
  assert.deepEqual(pair(await postEmail('/auth/forgot-password', { username: 'u1' })), [503, pc('9903')]);
  assert.equal(badKenh.calls.at(-1).sql, 'ROLLBACK');

  const { createRecoveryService } = require('../src/modules/auth/recovery.service');
  // User A kept old 10-digit username '0123456789' after changing phone to '0988888888';
  // User B has username 'benhnhan_b' with phone '0123456789' -> must resolve to 'benhnhan_b', NOT User A!
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('lower(a.ten_dang_nhap) = lower($1)')) {
        return { rows: [{ account_id: '10', username: '0123456789', phone: '0988888888' }] };
      }
      if (sql.includes('n.so_dien_thoai = $1')) {
        return { rows: [{ account_id: '20', username: 'benhnhan_b', phone: '0123456789' }] };
      }
      if (sql.includes('fn_tao_ma_khoi_phuc')) return { rows: [{ ket_qua: 'OK', recovery_id: '1', kenh: 'SMS', dia_chi_gui: '0123456789' }] };
      return { rows: [] };
    },
    release() {},
  };
  const service = createRecoveryService({ pool: { query: client.query, async connect() { return client; } }, smsSender: sender, otpGenerator: () => '123456' });
  await service.forgotPassword({ phone: '0123456789' }, { ip: '1.2.3' });
  const fnCall = calls.find((c) => c.sql.includes('fn_tao_ma_khoi_phuc'));
  assert.equal(fnCall.values[0], 'benhnhan_b');
  assert.equal(fnCall.values[2], null);

  // Two active accounts sharing the same phone must reject recovery by phone (400/2003)
  const sharedClient = {
    async query(sql) {
      if (sql.includes('lower(a.ten_dang_nhap) = lower($1)')) return { rows: [] };
      if (sql.includes('n.so_dien_thoai = $1')) {
        return { rows: [{ account_id: '10', username: 'u_a', phone: '0912345678' }, { account_id: '20', username: 'u_b', phone: '0912345678' }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const sharedService = createRecoveryService({ pool: { query: sharedClient.query, async connect() { return sharedClient; } }, smsSender: sender });
  await assert.rejects(() => sharedService.forgotPassword({ phone: '0912345678' }), (err) => err.status === 400 && err.code === '2003');
});

test('S2-10 & S3-#23: Telegram OTP client exposes channel=TELEGRAM, fails closed without explicit dev fallback, and routes mapped phones', async () => {
  let captured = null;
  const sender = createTelegramOtpSender(
    { botToken: '12345:AAH_test', chatId: '987654321', allowSharedChatFallback: true },
    {
      fetchImpl: async (url, init) => {
        captured = { url, init };
        return { ok: true, status: 200, async json() { return { ok: true }; } };
      },
    },
  );
  assert.equal(sender.channel, 'TELEGRAM');
  await sender.sendOtp({ to: '0912345678', code: '482913' });
  assert.equal(captured.url, 'https://api.telegram.org/bot12345:AAH_test/sendMessage');
  const parsed = JSON.parse(captured.init.body);
  assert.equal(parsed.chat_id, '987654321');
  assert.match(parsed.text, /482913/);
  assert.match(parsed.text, /0912345678/);

  // Fail-closed by default when phone is not in phoneChatMap (even if chatId is set)
  const failClosedSender = createTelegramOtpSender(
    { botToken: '12345:AAH_test', chatId: '987654321', phoneChatMap: { '0988888888': '111222333' } },
    { fetchImpl: async () => ({ ok: true, status: 200, async json() { return { ok: true }; } }) },
  );
  await assert.rejects(() => failClosedSender.sendOtp({ to: '0912345678', code: '222222' }), (err) => err.status === 503 && err.code === '9903');
  assert.equal(readSmsConfig({ NODE_ENV: 'production', TELEGRAM_BOT_TOKEN: '12345:AAH_test_token_1234567890', TELEGRAM_CHAT_ID: '987654321', TELEGRAM_ALLOW_SHARED_CHAT_FALLBACK: 'true' }, 'nonexistent-env-file').allowSharedChatFallback, false);
  assert.equal(readSmsConfig({ NODE_ENV: 'development', TELEGRAM_BOT_TOKEN: '12345:AAH_test_token_1234567890', TELEGRAM_CHAT_ID: '987654321', TELEGRAM_ALLOW_SHARED_CHAT_FALLBACK: 'true' }, 'nonexistent-env-file').allowSharedChatFallback, true);

  const failing = createTelegramOtpSender(
    { botToken: '12345:AAH_test', chatId: '987654321', allowSharedChatFallback: true },
    { fetchImpl: async () => ({ ok: false, status: 403 }) },
  );
  await assert.rejects(() => failing.sendOtp({ to: '0912345678', code: '482913' }), (err) => err.status === 503 && err.code === '9903');

  // Per-phone routing via phoneChatMap with explicit dev fallback
  const routed = [];
  const mappedSender = createTelegramOtpSender(
    { botToken: '12345:AAH_test', chatId: '987654321', allowSharedChatFallback: true, phoneChatMap: { '0988888888': '111222333' } },
    { fetchImpl: async (_url, init) => { routed.push(JSON.parse(init.body).chat_id); return { ok: true, status: 200, async json() { return { ok: true }; } }; } },
  );
  await mappedSender.sendOtp({ to: '0988888888', code: '111111' });
  await mappedSender.sendOtp({ to: '0912345678', code: '222222' });
  assert.deepEqual(routed, ['111222333', '987654321']);

  const strictSender = createTelegramOtpSender(
    { botToken: '12345:AAH_test', chatId: null, phoneChatMap: { '0988888888': '111222333' } },
    { fetchImpl: async () => ({ ok: true, status: 200, async json() { return { ok: true }; } }) },
  );
  await assert.rejects(() => strictSender.sendOtp({ to: '0912345678', code: '222222' }), (err) => err.status === 503 && err.code === '9903');
  await assert.rejects(() => mappedSender.sendOtp({ to: '', code: '222222' }), (err) => err.status === 503 && err.code === '9903');
});

test('S3-01: forgot-password rejects all-digit malformed phone sent as username with 400/2004 while preserving 200 anti-enumeration for valid 10-digit unknown phones', async (t) => {
  const sender = { channel: 'TELEGRAM', async sendOtp() {} };
  const post = await serve(t, setup({ smsSender: sender, createResult: { ket_qua: 'KHONG_TIM_THAY' } }).app);
  assert.deepEqual(pair(await post('/auth/forgot-password', { username: '0123456' })), [400, pc('2004')]);
  assert.deepEqual(pair(await post('/auth/forgot-password', { phone: '0123456' })), [400, pc('2004')]);
  assert.deepEqual(pair(await post('/auth/forgot-password', { phone: '0999888777' })), [200, '1000']);
  assert.deepEqual(pair(await post('/auth/forgot-password', { username: 'unknown_user_99' })), [200, '1000']);
});

test('Bug #29: resolveUsername runs sequentially on client and stale phone returns generic 200 without creating OTP or sending SMS (and verify/reset reject without passing null to SQL)', async () => {
  const { createRecoveryService } = require('../src/modules/auth/recovery.service');
  let inFlight = 0;
  let maxInFlight = 0;
  let createCalls = 0;
  let sentCalls = 0;
  const checkCalls = [];
  const resetCalls = [];

  const run = async (sql, values) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 10));
    try {
      if (sql.includes('lower(a.ten_dang_nhap) = lower($1)')) {
        // Account A kept old phone '0912345678' as username after changing so_dien_thoai to '0988888888'.
        return { rows: [{ account_id: '10', username: '0912345678', phone: '0988888888' }] };
      }
      if (sql.includes('n.so_dien_thoai = $1')) return { rows: [] };
      if (sql.includes('fn_tao_ma_khoi_phuc')) { createCalls += 1; return { rows: [{ ket_qua: 'OK', recovery_id: '1', kenh: 'SMS', dia_chi_gui: '0988888888' }] }; }
      if (sql.includes('fn_kiem_tra_ma_khoi_phuc')) { checkCalls.push(values); return { rows: [{ status: 'KHONG_HOP_LE' }] }; }
      if (sql.includes('fn_dat_lai_mat_khau')) { resetCalls.push(values); return { rows: [{ status: 'KHONG_HOP_LE' }] }; }
      return { rows: [] };
    } finally {
      inFlight -= 1;
    }
  };
  const client = { query: run, release() {} };
  const sender = { channel: 'SMS', async sendOtp() { sentCalls += 1; } };
  const service = createRecoveryService({
    pool: { query: run, async connect() { return client; } },
    smsSender: sender,
    otpGenerator: () => '123456',
  });

  const forgot = await service.forgotPassword({ phone: '0912345678' });
  assert.deepEqual(forgot, { sent: true, channel: 'SMS', expires_in: 300 });
  assert.equal(maxInFlight, 1, 'queries on transactional client must not overlap concurrently');
  assert.equal(createCalls, 0, 'stale phone must not call fn_tao_ma_khoi_phuc');
  assert.equal(sentCalls, 0, 'stale phone must not call sendOtp');

  await assert.rejects(() => service.verifyOtp({ phone: '0912345678', otp: '123456' }), (err) => err.status === 400 && err.code === '3004');
  assert.equal(checkCalls.length, 0, 'verifyOtp must not pass null username to SQL');
  await assert.rejects(() => service.resetPassword({ phone: '0912345678', otp: '123456', new_password: 'NewPassword123' }), (err) => err.status === 400 && err.code === '3004');
  assert.equal(resetCalls.length, 0, 'resetPassword must not pass null username to SQL');
});
