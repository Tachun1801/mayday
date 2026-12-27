const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { createAuthModule, createLoginLimiter } = require('../src/modules/auth/auth');
const { verifyBcryptPassword } = require('../src/modules/auth/auth.service');
const { BCRYPT_COST, DUMMY_BCRYPT_HASH } = require('../src/shared/password-policy');
const { withSessions } = require('./session-fake');
const { publicCode: pc } = require('../src/shared/response-codes');
const SECRET = 'synthetic-auth-test-secret-at-least-32-bytes';
const PASSWORD = 'fixture-only-password';
const HASH = bcrypt.hashSync(PASSWORD, 4);

function fixture(overrides = {}) {
  const account = {
    account_id: '9007199254740993', person_id: '9007199254740995', username: 'fixture', full_name: 'Synthetic Fixture Person', phone: '0912345678', role_id: '3',
    branch_id: '2', staff_id: '9007199254740995', patient_id: null, password_hash: HASH, is_active: true, permissions: ['fixture.read'],
  };
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      assert.match(sql.trim(), /^SELECT /);
      assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|CREATE|DROP|ALTER)\b/i);
      const found = sql.includes('lower(a.ten_dang_nhap)') ? params[0].toLowerCase() === account.username.toLowerCase()
        : sql.includes('n.so_dien_thoai = $1') ? params[0] === account.phone && account.is_active : params[0] === account.account_id;
      return { rows: found ? [{ ...account, permissions: [...account.permissions] }] : [] };
    },
  };
  return { account, calls, auth: createAuthModule({ pool: withSessions(pool), jwtSecret: SECRET, actionPermissions: { read: 'fixture.read' }, ...overrides }) };
}
function runMiddleware(middleware, req) { return new Promise((resolve) => middleware(req, {}, (error) => resolve(error))); }
function request(token) { return { get: () => token == null ? undefined : `Bearer ${token}` }; }

test('login returns safe string IDs and HS256 JWT, with no hash or private account fields', async () => {
  const { auth, account, calls } = fixture();
  const result = await auth.service.login({ username: 'Fixture', password: PASSWORD });
  assert.equal(result.expires_in, 900);
  assert.equal(result.user_info.account_id, account.account_id);
  assert.equal(result.user_info.person_id, account.person_id);
  assert.equal(result.user_info.patient_id, null);
  assert.deepEqual(result.user_info.permissions, ['fixture.read']);
  assert.deepEqual(result.user_info.allowed_actions, ['read']);
  assert.doesNotMatch(JSON.stringify(result), /password_hash|is_active/);
  assert.ok(!JSON.stringify(result).includes(HASH));
  const claims = jwt.verify(result.token, SECRET, { algorithms: ['HS256'], issuer: 'mayday', audience: 'mayday-clients' });
  assert.equal(claims.sub, account.account_id);
  assert.equal(claims.exp - claims.iat, 900);
  assert.equal(claims.credential_version.length, 64);
  assert.ok(!JSON.stringify(claims).includes(HASH));
  assert.deepEqual(calls[0].params, ['Fixture']);
  assert.match(calls[0].sql, /lower\(\$1\)/);
});

test('S3-#3: login unifies unknown account, inactive account, and wrong password to 401/3008 (anti-enumeration)', async () => {
  const { auth, account } = fixture();
  await assert.rejects(auth.service.login({ username: 'missing', password: PASSWORD }), { status: 401, code: '3008', expose: true });
  await assert.rejects(auth.service.login({ phone: '0999999999', password: PASSWORD }), { status: 401, code: '3008' });
  await assert.rejects(auth.service.login({ username: 'fixture', password: 'wrong' }), { status: 401, code: '3008', message: 'Invalid credentials' });
  account.is_active = false;
  await assert.rejects(auth.service.login({ username: 'fixture', password: PASSWORD }), { status: 401, code: '3008' });
});

test('login accepts phone (Sheet 1.2) and returns user_id/display_name next to existing user_info fields', async () => {
  const { auth, account, calls } = fixture();
  const result = await auth.service.login({ phone: account.phone, password: PASSWORD });
  assert.equal(result.user_info.user_id, account.account_id);
  assert.equal(result.user_info.account_id, account.account_id);
  assert.equal(result.user_info.display_name, 'Synthetic Person');
  assert.equal(result.user_info.phone, '0912345678');
  assert.equal(calls.length, 2);
  assert.match(calls[1].sql, /n\.so_dien_thoai = \$1/);
});

test('phone shared by several active accounts cannot log in; username still can', async () => {
  const { account } = fixture();
  const rows = [{ ...account }, { ...account, account_id: '2' }];
  const pool = { async query(sql) { return { rows: sql.includes('lower(a.ten_dang_nhap)') ? [] : rows }; } };
  const shared = createAuthModule({ pool: withSessions(pool), jwtSecret: SECRET });
  await assert.rejects(shared.service.login({ phone: account.phone, password: PASSWORD }), { status: 400, code: '2003' });
});

test('phone login does not fall into another account whose username looks like that phone', async () => {
  const { account } = fixture();
  const other = { ...account, account_id: '2', username: account.phone, phone: '0911111111' };
  const pool = { async query(sql) { return { rows: sql.includes('lower(a.ten_dang_nhap)') ? [other] : [account] }; } };
  await assert.rejects(createAuthModule({ pool: withSessions(pool), jwtSecret: SECRET }).service.login({ phone: account.phone, password: PASSWORD }), { status: 400, code: '2003' });
  const own = { ...account, username: account.phone };
  const ownPool = { async query() { return { rows: [own] }; } };
  const result = await createAuthModule({ pool: withSessions(ownPool), jwtSecret: SECRET }).service.login({ phone: account.phone, password: PASSWORD });
  assert.equal(result.user_info.account_id, account.account_id);
});

test('Bug #12: 10-digit username logs in directly without phone disambiguation; phone login still rejects ambiguity and never falls into unrelated username', async () => {
  const { account } = fixture();
  const accountA = { ...account, account_id: '10', person_id: '110', username: '0912345678', phone: '0988888888' };
  const accountB = { ...account, account_id: '20', person_id: '120', username: 'patient_b', phone: '0912345678' };
  const pool = {
    async query(sql, params) {
      if (sql.includes('lower(a.ten_dang_nhap)')) {
        return { rows: [accountA, accountB].filter((a) => a.username.toLowerCase() === params[0].toLowerCase()) };
      }
      if (sql.includes('n.so_dien_thoai = $1')) {
        return { rows: [accountA, accountB].filter((a) => a.phone === params[0] && a.is_active) };
      }
      return { rows: [accountA, accountB].filter((a) => a.account_id === params[0]) };
    },
  };
  const service = createAuthModule({ pool: withSessions(pool), jwtSecret: SECRET }).service;

  const resA = await service.login({ username: '0912345678', password: PASSWORD });
  assert.equal(resA.user_info.account_id, '10');
  const resB = await service.login({ username: 'patient_b', password: PASSWORD });
  assert.equal(resB.user_info.account_id, '20');
  await assert.rejects(service.login({ phone: '0912345678', password: PASSWORD }), { status: 400, code: '2003' });

  // Phone login with 0 active phone matches must not fall into Account A whose username equals that phone.
  const onlyA = {
    async query(sql, params) {
      if (sql.includes('lower(a.ten_dang_nhap)')) return { rows: params[0] === accountA.username ? [accountA] : [] };
      if (sql.includes('n.so_dien_thoai = $1')) return { rows: [] };
      return { rows: params[0] === accountA.account_id ? [accountA] : [] };
    },
  };
  await assert.rejects(createAuthModule({ pool: withSessions(onlyA), jwtSecret: SECRET }).service.login({ phone: '0912345678', password: PASSWORD }), { status: 401, code: '3008' });

  // Legacy client sending a 10-digit phone in `username` still falls back when no exact username matches.
  const onlyB = {
    async query(sql, params) {
      if (sql.includes('lower(a.ten_dang_nhap)')) return { rows: [] };
      if (sql.includes('n.so_dien_thoai = $1')) return { rows: params[0] === accountB.phone ? [accountB] : [] };
      return { rows: params[0] === accountB.account_id ? [accountB] : [] };
    },
  };
  const legacyRes = await createAuthModule({ pool: withSessions(onlyB), jwtSecret: SECRET }).service.login({ username: '0912345678', password: PASSWORD });
  assert.equal(legacyRes.user_info.account_id, '20');
});

test('BUG-01: active phone login ignores inactive account whose username equals that phone', async () => {
  const { account } = fixture();
  const victim = { ...account, account_id: '20', person_id: '120', username: 'victim_user', phone: '0912345678', is_active: true };
  for (const ghostPhone of ['0912345678', '0988888888']) {
    const ghost = { ...account, account_id: '10', person_id: '110', username: '0912345678', phone: ghostPhone, is_active: false };
    const pool = {
      async query(sql, params) {
        if (sql.includes('lower(a.ten_dang_nhap)')) {
          return { rows: [ghost, victim].filter((a) => a.username.toLowerCase() === params[0].toLowerCase()) };
        }
        if (sql.includes('n.so_dien_thoai = $1')) {
          return { rows: [ghost, victim].filter((a) => a.phone === params[0] && a.is_active) };
        }
        return { rows: [ghost, victim].filter((a) => a.account_id === params[0]) };
      },
    };
    const res = await createAuthModule({ pool: withSessions(pool), jwtSecret: SECRET }).service.login({ phone: '0912345678', password: PASSWORD });
    assert.equal(res.user_info.account_id, '20');
    const webRes = await createAuthModule({ pool: withSessions(pool), jwtSecret: SECRET }).service.login({ username: '0912345678', password: PASSWORD });
    assert.equal(webRes.user_info.account_id, '20');
  }

  // Inactive ghost alone with no active phone match must still reject 401/3008.
  const ghostOnly = { ...account, account_id: '10', person_id: '110', username: '0912345678', phone: '0912345678', is_active: false };
  const ghostOnlyPool = {
    async query(sql, params) {
      if (sql.includes('lower(a.ten_dang_nhap)')) return { rows: params[0] === ghostOnly.username ? [ghostOnly] : [] };
      if (sql.includes('n.so_dien_thoai = $1')) return { rows: [] };
      return { rows: params[0] === ghostOnly.account_id ? [ghostOnly] : [] };
    },
  };
  await assert.rejects(
    createAuthModule({ pool: withSessions(ghostOnlyPool), jwtSecret: SECRET }).service.login({ phone: '0912345678', password: PASSWORD }),
    { status: 401, code: '3008' },
  );
  await assert.rejects(
    createAuthModule({ pool: withSessions(ghostOnlyPool), jwtSecret: SECRET }).service.login({ username: '0912345678', password: PASSWORD }),
    { status: 401, code: '3008' },
  );
});

test('invalid login input is rejected before SQL, including oversized bcrypt input', async () => {
  const { auth, calls } = fixture();
  for (const [input, code] of [[null, '2003'], [[], '2003'], [{}, '2001'], [{ username: '', password: PASSWORD }, '2001'],
    [{ phone: '0912345678' }, '2001'], [{ phone: 912345678, password: PASSWORD }, '2002'], [{ phone: '09123', password: PASSWORD }, '2004'],
    [{ username: 'fixture', password: 'x'.repeat(73) }, '2003'], [{ username: 'fixture', password: PASSWORD, role_id: '1' }, '2003']]) {
    await assert.rejects(auth.service.login(input), { status: 400, code });
  }
  assert.equal(calls.length, 0);
});

test('authentication rejects missing, invalid, expired and wrong-algorithm JWT with 401', async () => {
  const { auth } = fixture();
  assert.equal((await runMiddleware(auth.authenticate, request())).code, '3003');
  assert.equal((await runMiddleware(auth.authenticate, request('bad-token'))).status, 401);
  const expired = jwt.sign({ exp: 1 }, SECRET, { algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients', subject: '1' });
  assert.equal((await runMiddleware(auth.authenticate, request(expired))).code, '3002');
  const wrongAlgorithm = jwt.sign({}, SECRET, { algorithm: 'HS384', issuer: 'mayday', audience: 'mayday-clients', subject: '1' });
  assert.equal((await runMiddleware(auth.authenticate, request(wrongAlgorithm))).code, '3001');
});

test('authentication reloads active status and actual permission names on every request', async () => {
  const { auth, account } = fixture();
  const { token } = await auth.service.login({ username: 'fixture', password: PASSWORD });
  const req = request(token);
  assert.equal(await runMiddleware(auth.authenticate, req), undefined);
  assert.equal(req.auth.account_id, account.account_id);
  account.permissions = ['fixture.changed'];
  const second = request(token);
  assert.equal(await runMiddleware(auth.authenticate, second), undefined);
  assert.deepEqual(second.auth.permissions, ['fixture.changed']);
  account.is_active = false;
  assert.equal((await runMiddleware(auth.authenticate, request(token))).status, 401);
});

test('changing stored hash invalidates old JWT without exposing password hash', async () => {
  const { auth, account } = fixture();
  const { token } = await auth.service.login({ username: 'fixture', password: PASSWORD });
  account.password_hash = bcrypt.hashSync('replacement-fixture-password', 4);
  await assert.rejects(auth.service.authenticateToken(token), { status: 401, code: '3001' });
});

test('authorize denies absent principal, unmapped action and missing permission; no role-name bypass', async () => {
  const { auth } = fixture();
  assert.equal((await runMiddleware(auth.authorize('read'), {})).status, 401);
  assert.equal((await runMiddleware(auth.authorize('unmapped'), { auth: { permissions: ['fixture.read'], role_id: 'admin' } })).status, 403);
  assert.equal((await runMiddleware(auth.authorize('read'), { auth: { permissions: [], role_id: 'admin' } })).status, 403);
  assert.equal(await runMiddleware(auth.authorize('read'), { auth: { permissions: ['fixture.read'] } }), undefined);
});

test('loadPrincipal distinguishes account/person and rejects malformed IDs before querying', async () => {
  const { auth, account, calls } = fixture();
  const principal = await auth.loadPrincipal(account.account_id);
  assert.equal(principal.person_id, account.person_id);
  assert.equal(principal.account_id, account.account_id);
  assert.ok(!Object.hasOwn(principal, 'password_hash'));
  assert.deepEqual(calls[0].params, [account.account_id]);
  const before = calls.length;
  for (const id of ['1 OR 1=1', '9223372036854775808', '-1']) {
    await assert.rejects(auth.loadPrincipal(id), { status: 401, code: '3001' });
  }
  assert.equal(calls.length, before);
});

test('password verifier recognizes bcrypt, enforces cost-12 dummy hash and refuses plaintext/unsupported stored hashes', async () => {
  assert.equal(BCRYPT_COST, 12);
  assert.equal(bcrypt.getRounds(DUMMY_BCRYPT_HASH), BCRYPT_COST);
  assert.match(DUMMY_BCRYPT_HASH, /^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/);
  assert.equal(await verifyBcryptPassword(PASSWORD, HASH), true);
  assert.equal(await verifyBcryptPassword('wrong', HASH), false);
  assert.equal(await verifyBcryptPassword(PASSWORD, PASSWORD), false);
});

test('login limiter bounds local attempts/source entries, expires them and supports endpoint-specific messages', () => {
  let now = 0;
  const limiter = createLoginLimiter({ now: () => now, maxEntries: 1, maxAttempts: 2, windowMs: 1000, message: 'Too many registration attempts' });
  const response = { set() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  let passed = 0;
  const next = () => { passed += 1; };
  limiter({ ip: 'synthetic-source' }, response, next);
  limiter({ ip: 'synthetic-source' }, response, next);
  limiter({ ip: 'synthetic-source' }, response, next);
  assert.equal(passed, 2);
  assert.equal(response.statusCode, 429);
  assert.deepEqual(response.body, { code: '1009', message: 'Too many registration attempts', data: null });
  limiter({ ip: 'another-source' }, response, next);
  assert.equal(passed, 2);
  now = 1000;
  limiter({ ip: 'another-source' }, response, next);
  assert.equal(passed, 3);
});

test('auth HTTP contract returns safe envelopes and /me ignores client-selected account IDs', async (t) => {
  const express = require('express');
  const { once } = require('node:events');
  const { errorHandler } = require('../src/shared/http');
  const { auth, account } = fixture();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', auth.router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const missing = await fetch(`${base}/me`);
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).code, pc('3003'));
  const invalid = await fetch(`${base}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, pc('2001'));
  const login = await fetch(`${base}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  assert.equal(login.status, 200);
  const envelope = await login.json();
  assert.equal(envelope.code, '1000');
  assert.equal(envelope.data.expires_in, 900);
  const me = await fetch(`${base}/me?account_id=other-account`, { headers: { Authorization: `Bearer ${envelope.data.token}` } });
  assert.equal(me.status, 200);
  const body = await me.json();
  assert.equal(body.data.user_info.account_id, account.account_id);
  assert.deepEqual(body.data.user_info.permissions, ['fixture.read']);
  assert.deepEqual(body.data.user_info.allowed_actions, ['read']);
  assert.deepEqual(envelope.data.user_info.allowed_actions, ['read']);
  assert.ok(!JSON.stringify(body).includes(HASH));
  assert.ok(!JSON.stringify(body).includes('password_hash'));
  assert.deepEqual(login.headers.getSetCookie(), []);

  const webHeaders = { 'X-Mayday-Web-Session': '1' };
  const androidLogin = await fetch(`${base}/login`, {
    method: 'POST', headers: { ...webHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD, platform: 'ANDROID' }),
  });
  assert.equal(androidLogin.status, 200);
  assert.deepEqual(androidLogin.headers.getSetCookie(), []);
  const androidData = (await androidLogin.json()).data;
  assert.equal(typeof androidData.refresh_token, 'string');

  const webLogin = await fetch(`${base}/login`, {
    method: 'POST', headers: { ...webHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  assert.equal(webLogin.status, 200);
  const cookies = webLogin.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  for (const header of cookies) {
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Strict/);
    assert.match(header, /Path=\/api\/v1\/auth/);
  }
  const webLoginData = (await webLogin.json()).data;
  assert.equal(webLoginData.can_refresh, true);
  assert.equal(Object.hasOwn(webLoginData, 'refresh_token'), false);

  const cookie = `unrelated=foo=bar==; ${cookies.map(header => header.split(';')[0]).join('; ')}`;
  const omittedHeader = await fetch(`${base}/web-session`, { headers: { cookie } });
  assert.equal(omittedHeader.status, 401);
  const bootstrap = await fetch(`${base}/web-session`, { headers: { ...webHeaders, cookie } });
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.headers.get('cache-control'), 'no-store');
  const restored = (await bootstrap.json()).data;
  assert.equal(restored.user_info.account_id, account.account_id);
  assert.equal(restored.web_session_id, webLoginData.web_session_id);
  assert.equal(restored.can_refresh, true);
  assert.equal(Object.hasOwn(restored, 'refresh_token'), false);

  // Lowercase 'bearer' scheme still clears matching web cookies on logout
  const logout = await fetch(`${base}/logout`, {
    method: 'POST', headers: { ...webHeaders, cookie, Authorization: `bearer ${restored.token}` },
  });
  assert.equal(logout.status, 200);
  const expired = logout.headers.getSetCookie();
  assert.equal(expired.length, 2);
  for (const header of expired) assert.match(header, /Expires=Thu, 01 Jan 1970/);
  const cleared = await fetch(`${base}/web-session`, { headers: webHeaders });
  assert.equal(cleared.status, 401);
});

test('cross-origin HTTPS web-session uses SameSite=None; Secure cookies and includes refresh_token fallback in memory', async (t) => {
  const { auth } = fixture({ nodeEnv: 'production' });
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', auth.router);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: pc(error.code) || null, message: error.message, data: null }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const crossHeaders = {
    'X-Mayday-Web-Session': '1',
    Origin: 'https://mayday-three.vercel.app',
    'Content-Type': 'application/json',
  };
  const login = await fetch(`${base}/login`, {
    method: 'POST',
    headers: crossHeaders,
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  assert.equal(login.status, 200);
  const cookies = login.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  for (const header of cookies) {
    assert.match(header, /HttpOnly/);
    assert.match(header, /Secure/);
    assert.match(header, /SameSite=None/);
    assert.match(header, /Path=\/api\/v1\/auth/);
  }
  const loginData = (await login.json()).data;
  assert.equal(loginData.can_refresh, true);
  assert.equal(typeof loginData.refresh_token, 'string');
});

test('web-session rejects access token that expires during async verification (expires_in <= 0)', async () => {
  const { auth } = fixture();
  const express = require('express');
  const app = express();
  app.use(express.json());
  const originalAuthenticate = auth.service.authenticate;
  auth.service.authenticate = async (token) => {
    const res = await originalAuthenticate(token);
    return { ...res, expiresAt: Math.floor(Date.now() / 1000) };
  };
  app.use('/api/v1/auth', auth.router);
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ code: pc(error.code) || null, message: error.message, data: null }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
    const login = await fetch(`${base}/login`, {
      method: 'POST', headers: { 'X-Mayday-Web-Session': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
    });
    const cookie = login.headers.getSetCookie().map((h) => h.split(';')[0]).join('; ');
    const res = await fetch(`${base}/web-session`, { headers: { 'X-Mayday-Web-Session': '1', cookie } });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, pc('3002'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
