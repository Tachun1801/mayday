const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createAuthModule } = require('../src/modules/auth/auth');

const SECRET = 'synthetic-session-test-secret-at-least-32-bytes';
const PASSWORD = 'fixture-only-password';
const HASH = bcrypt.hashSync(PASSWORD, 4);
const sha = (value) => createHash('sha256').update(value).digest('hex');

function fixture({ rotate = 'OK', active = true, revokeThrows = null, createThrows = null } = {}) {
  const account = {
    account_id: '12', person_id: '34', username: 'fixture', full_name: 'Synthetic Fixture Person', phone: '0912345678', role_id: '4',
    branch_id: null, staff_id: null, patient_id: '34', password_hash: HASH, is_active: true, permissions: [],
  };
  const state = { created: [], rotated: [], revoked: [], sqls: [], tokens: new Map(), status: rotate, active };
  const query = async (sql, params) => {
    state.sqls.push(sql);
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (/FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) {
      return { rows: [{ is_active: account.is_active, password_hash: account.password_hash }] };
    }
    if (/fn_tao_phien_dang_nhap/.test(sql)) {
      if (createThrows) throw createThrows;
      state.created.push({ sql, params });
      state.tokens.set(params[1].toString('hex'), '77');
      return { rows: [{ session_id: '77', revoked_others: 1 }] };
    }
    if (/fn_lam_moi_refresh_token/.test(sql)) {
      state.rotated.push(params);
      if (state.status === 'OK') state.tokens.set(params[1].toString('hex'), '77');
      return { rows: [{ status: state.status }] };
    }
    if (/FROM public.refreshtoken r JOIN/.test(sql)) {
      const session = state.tokens.get(params[0].toString('hex'));
      return { rows: session ? [{ session_id: session, account_id: account.account_id }] : [] };
    }
    if (/fn_phien_con_hieu_luc/.test(sql)) return { rows: [{ active: state.active }] };
    if (/fn_thu_hoi_phien/.test(sql)) {
      if (revokeThrows) throw revokeThrows;
      state.revoked.push(params);
      return { rows: [{ revoked: true }] };
    }
    if (/UPDATE public\.taikhoan SET mat_khau_ma_hoa/.test(sql)) {
      account.password_hash = params[0];
      return { rows: [{ account_id: account.account_id }] };
    }
    const found = sql.includes('lower(a.ten_dang_nhap)') ? params[0].toLowerCase() === account.username : params[0] === account.account_id;
    return { rows: found ? [{ ...account, permissions: [] }] : [] };
  };
  const client = { query, release() {} };
  const pool = { query, async connect() { return client; } };
  return { state, account, pool, auth: createAuthModule({ pool, jwtSecret: SECRET }) };
}

test('Bug #13: login rejects with 401/3008 without creating a session when password hash or active status changes before lock', async () => {
  for (const mutate of [
    (account) => { account.password_hash = bcrypt.hashSync('concurrent-new-password', 4); },
    (account) => { account.is_active = false; },
  ]) {
    const account = {
      account_id: '12', person_id: '34', username: 'fixture', full_name: 'Synthetic Fixture Person', phone: '0912345678', role_id: '4',
      branch_id: null, staff_id: null, patient_id: '34', password_hash: HASH, is_active: true, permissions: [],
    };
    const sqls = [];
    const query = async (sql, params) => {
      sqls.push(sql);
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (/FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(sql)) {
        mutate(account);
        return { rows: [{ is_active: account.is_active, password_hash: account.password_hash }] };
      }
      if (/fn_tao_phien_dang_nhap/.test(sql)) return { rows: [{ session_id: '77', revoked_others: 0 }] };
      const found = sql.includes('lower(a.ten_dang_nhap)') ? params[0].toLowerCase() === account.username : params[0] === account.account_id;
      return { rows: found ? [{ ...account, permissions: [] }] : [] };
    };
    const client = { query, release() {} };
    const auth = createAuthModule({ pool: { query, async connect() { return client; } }, jwtSecret: SECRET });
    await assert.rejects(auth.service.login({ username: 'fixture', password: PASSWORD }), { status: 401, code: '3008' });
    assert.equal(sqls.some((s) => /fn_tao_phien_dang_nhap/.test(s)), false);
  }
});

test('login opens a session: stores only the sha256 of a random refresh token, defaults platform to WEB, puts sid in the JWT', async () => {
  const { auth, state } = fixture();
  const result = await auth.service.login({ username: 'fixture', password: PASSWORD }, { ip: '203.0.113.9' });
  assert.match(result.refresh_token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.expired, '900');
  assert.equal(result.expires_in, 900);
  const [accountId, tokenHash, platform, device, ip, personId] = state.created[0].params;
  assert.equal(accountId, '12');
  assert.equal(tokenHash.toString('hex'), sha(result.refresh_token));
  assert.equal(platform, 'WEB');
  assert.equal(device, null);
  assert.equal(ip, '203.0.113.9');
  assert.equal(personId, '34');
  assert.match(state.created[0].sql, /fn_thu_hoi_moi_phien\(/);
  const beginIdx = state.sqls.indexOf('BEGIN');
  const lockIdx = state.sqls.findIndex((s) => /FROM public\.taikhoan WHERE ma_tai_khoan = \$1 FOR UPDATE/.test(s));
  const createIdx = state.sqls.findIndex((s) => /fn_tao_phien_dang_nhap/.test(s));
  const commitIdx = state.sqls.indexOf('COMMIT');
  assert.ok(beginIdx >= 0 && lockIdx > beginIdx && createIdx > lockIdx && commitIdx > createIdx, 'login must serialize on FOR UPDATE inside a transaction');
  assert.equal(jwt.verify(result.token, SECRET).sid, '77');
  assert.ok(!JSON.stringify(state.created).includes(result.refresh_token));
});

test('login accepts platform/device_name, rejects others, and ignores a non-IP client address', async () => {
  const { auth, state } = fixture();
  await auth.service.login({ username: 'fixture', password: PASSWORD, platform: 'ANDROID', device_name: '  Pixel 8 ' }, { ip: 'not-an-ip' });
  assert.deepEqual(state.created[0].params.slice(2, 5), ['ANDROID', 'Pixel 8', null]);
  for (const bad of [{ platform: 'android' }, { platform: 'LINUX' }, { platform: 5 }, { device_name: '  ' }, { device_name: 'x'.repeat(151) }, { device_name: [] }]) {
    await assert.rejects(auth.service.login({ username: 'fixture', password: PASSWORD, ...bad }), { status: 400, code: '2003' });
  }
  assert.equal(state.created.length, 1);
});

test('S3-#3: login maps the DB function exception for a locked/missing account to 401/3008 and rethrows anything else', async () => {
  const locked = fixture({ createThrows: Object.assign(new Error('locked'), { code: 'P0001' }) });
  await assert.rejects(locked.auth.service.login({ username: 'fixture', password: PASSWORD }), { status: 401, code: '3008' });
  const broken = fixture({ createThrows: Object.assign(new Error('down'), { code: '08006' }) });
  await assert.rejects(broken.auth.service.login({ username: 'fixture', password: PASSWORD }), { code: '08006' });
});

test('refresh rotates the token and signs a new JWT for the same session', async () => {
  const { auth, state } = fixture();
  const login = await auth.service.login({ username: 'fixture', password: PASSWORD });
  const refreshed = await auth.service.refreshToken({ refresh_token: login.refresh_token }, { ip: '198.51.100.4' });
  assert.notEqual(refreshed.refresh_token, login.refresh_token);
  assert.equal(refreshed.expired, '900');
  assert.equal(jwt.verify(refreshed.token, SECRET).sid, '77');
  const [oldHash, newHash, ip] = state.rotated[0];
  assert.equal(oldHash.toString('hex'), sha(login.refresh_token));
  assert.equal(newHash.toString('hex'), sha(refreshed.refresh_token));
  assert.equal(ip, '198.51.100.4');
  assert.equal((await auth.service.authenticate(refreshed.token)).sessionId, '77');
});

test('refresh validates input before touching the database', async () => {
  const { auth, state } = fixture();
  const run = (body) => auth.service.refreshToken(body);
  await assert.rejects(run(undefined), { status: 400, code: '2001' });
  await assert.rejects(run({}), { status: 400, code: '2001' });
  await assert.rejects(run({ refresh_token: '' }), { status: 400, code: '2001' });
  await assert.rejects(run({ refresh_token: 5 }), { status: 400, code: '2002' });
  await assert.rejects(run([]), { status: 400, code: '2002' });
  await assert.rejects(run({ refresh_token: 'short' }), { status: 401, code: '3001' });
  await assert.rejects(run({ refresh_token: 'a'.repeat(43), extra: 1 }), { status: 400, code: '2003' });
  assert.equal(state.rotated.length, 0);
});

test('refresh maps every DB status; a reuse revocation is a single autocommit call that is never rolled back', async () => {
  const token = 'A'.repeat(43);
  for (const [status, expected] of [['KHONG_HOP_LE', '3001'], ['DA_THU_HOI', '3001'], ['TAI_SU_DUNG', '3001'], ['HET_HAN', '3002']]) {
    const { auth, state } = fixture({ rotate: status });
    await assert.rejects(auth.service.refreshToken({ refresh_token: token }), { status: 401, code: expected });
    assert.equal(state.rotated.length, 1, `${status}: exactly one DB call, no transaction wrapper around it`);
  }
});

test('authentication rejects tokens without a session id and tokens whose session is revoked', async () => {
  const { auth, account, state } = fixture();
  const login = await auth.service.login({ username: 'fixture', password: PASSWORD });
  await auth.service.authenticate(login.token);
  const claims = jwt.verify(login.token, SECRET);
  const legacy = jwt.sign({ credential_version: claims.credential_version }, SECRET, {
    algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients', subject: account.account_id, expiresIn: 60,
  });
  await assert.rejects(auth.service.authenticate(legacy), { status: 401, code: '3001' });
  state.active = false;
  await assert.rejects(auth.service.authenticate(login.token), { status: 401, code: '3001' });
});

test('logout revokes the current session as DANG_XUAT by the caller, and maps a permission exception to 3101', async () => {
  const { auth, state } = fixture();
  const login = await auth.service.login({ username: 'fixture', password: PASSWORD });
  const { principal, sessionId } = await auth.service.authenticate(login.token);
  assert.deepEqual(await auth.service.logout(principal, sessionId), {});
  assert.deepEqual(state.revoked[0], ['77', '12', '34']);
  const denied = fixture({ revokeThrows: Object.assign(new Error('no right'), { code: 'P0001' }) });
  await assert.rejects(denied.auth.service.logout({ account_id: '12', person_id: '34' }, '77'), { status: 403, code: '3101' });
});

test('HTTP: refresh-token needs no Authorization header, logout does, and both are writes', async (t) => {
  const { createApp } = require('../src/app/app');
  const { once } = require('node:events');
  const f = fixture();
  const server = createApp({ pool: f.pool, databaseWriteEnabled: true, authConfig: { jwtSecret: SECRET, patientSignupRoleId: '4' } }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const login = await (await post('/login', { username: 'fixture', password: PASSWORD })).json();
  assert.equal(login.code, '1000');
  const refreshed = await (await post('/refresh-token', { refresh_token: login.data.refresh_token })).json();
  assert.equal(refreshed.code, '1000');
  assert.ok(refreshed.data.token && refreshed.data.refresh_token);
  assert.equal((await post('/logout', {})).status, 401);
  const out = await (await post('/logout', {}, { Authorization: `Bearer ${refreshed.data.token}` })).json();
  assert.deepEqual(out, { code: '1000', message: 'Đăng xuất thành công', data: {} });
  // Slide 2 PUT /auth/change-password works alongside legacy POST.
  const putChange = await fetch(`${base}/change-password`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${refreshed.data.token}` },
    body: JSON.stringify({ old_password: 'wrong-password', new_password: 'new-password-123', confirm_password: 'new-password-123' }),
  });
  assert.equal(putChange.status, 400);
  assert.equal((await putChange.json()).code, '9995');
});

test('HTTP web-session: refresh-token rotates HttpOnly cookies without exposing refresh_token, multi-tab logout clears rotated cookies and revokes /web-session', async (t) => {
  const { createApp } = require('../src/app/app');
  const { once } = require('node:events');
  const f = fixture();
  const server = createApp({ pool: f.pool, databaseWriteEnabled: true, authConfig: { jwtSecret: SECRET, patientSignupRoleId: '4' } }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const webHeaders = { 'X-Mayday-Web-Session': '1' };

  const loginRes = await fetch(`${base}/login`, {
    method: 'POST', headers: { ...webHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  assert.equal(loginRes.status, 200);
  const loginCookies = loginRes.headers.getSetCookie();
  assert.equal(loginCookies.length, 2);
  const loginData = (await loginRes.json()).data;
  assert.equal(loginData.can_refresh, true);
  assert.equal(Object.hasOwn(loginData, 'refresh_token'), false);
  const cookieHeader = loginCookies.map((h) => h.split(';')[0]).join('; ');

  // Rotate via HttpOnly cookie with empty body
  const refreshRes = await fetch(`${base}/refresh-token`, {
    method: 'POST', headers: { ...webHeaders, cookie: cookieHeader, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(refreshRes.status, 200);
  const rotatedCookies = refreshRes.headers.getSetCookie();
  assert.equal(rotatedCookies.length, 2);
  const refreshData = (await refreshRes.json()).data;
  assert.equal(refreshData.can_refresh, true);
  assert.equal(Object.hasOwn(refreshData, 'refresh_token'), false);
  const rotatedCookieHeader = rotatedCookies.map((h) => h.split(';')[0]).join('; ');

  // Multi-tab logout presenting the earlier token of the same session clears the rotated cookies
  const logoutRes = await fetch(`${base}/logout`, {
    method: 'POST', headers: { ...webHeaders, cookie: rotatedCookieHeader, Authorization: `bearer ${loginData.token}` },
  });
  assert.equal(logoutRes.status, 200);
  const clearedCookies = logoutRes.headers.getSetCookie();
  assert.equal(clearedCookies.length, 2);
  for (const header of clearedCookies) assert.match(header, /Expires=Thu, 01 Jan 1970/);

  // Simulating DB marking session inactive after revoke -> /web-session with stale cookie returns 401
  f.state.active = false;
  const staleRes = await fetch(`${base}/web-session`, { headers: { ...webHeaders, cookie: rotatedCookieHeader } });
  assert.equal(staleRes.status, 401);

  // Array body on POST /refresh-token must be rejected (400/1003), not coerced into cookie fallback
  const badArray = await fetch(`${base}/refresh-token`, {
    method: 'POST', headers: { ...webHeaders, cookie: rotatedCookieHeader, 'Content-Type': 'application/json' },
    body: '[]',
  });
  assert.equal(badArray.status, 400);
  assert.equal((await badArray.json()).code, '1003');

  // Re-login as web session: cookie-only logout requires X-Mayday-Web-Session: 1 and rejects malformed Authorization
  f.state.active = true;
  const loginCookieOnly = await fetch(`${base}/login`, {
    method: 'POST', headers: { ...webHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  const cookieOnlyHeader = loginCookieOnly.headers.getSetCookie().map((h) => h.split(';')[0]).join('; ');
  const revokedBefore = f.state.revoked.length;
  // Missing X-Mayday-Web-Session header (CSRF guard) -> 401
  assert.equal((await fetch(`${base}/logout`, { method: 'POST', headers: { cookie: cookieOnlyHeader } })).status, 401);
  // Explicit malformed Authorization must never fall back to cookie -> 401
  assert.equal((await fetch(`${base}/logout`, { method: 'POST', headers: { ...webHeaders, cookie: cookieOnlyHeader, Authorization: 'Basic abc' } })).status, 401);
  // Valid web-session cookie + header without Authorization -> 200, revokes session & clears both cookies
  const cookieLogout = await fetch(`${base}/logout`, {
    method: 'POST', headers: { ...webHeaders, cookie: cookieOnlyHeader },
  });
  assert.equal(cookieLogout.status, 200);
  assert.equal(f.state.revoked.length, revokedBefore + 1);
  const cookieLogoutCleared = cookieLogout.headers.getSetCookie();
  assert.equal(cookieLogoutCleared.length, 2);
  for (const header of cookieLogoutCleared) assert.match(header, /Expires=Thu, 01 Jan 1970/);

  // Re-login as web session: DELETE /sessions/:currentSid and POST /change-password clear web cookies
  f.state.active = true;
  const login2 = await fetch(`${base}/login`, {
    method: 'POST', headers: { ...webHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  const login2Data = (await login2.json()).data;
  const login2Cookie = login2.headers.getSetCookie().map((h) => h.split(';')[0]).join('; ');

  const revokeOwn = await fetch(`${base}/sessions/${login2Data.web_session_id}`, {
    method: 'DELETE', headers: { ...webHeaders, cookie: login2Cookie, Authorization: `Bearer ${login2Data.token}` },
  });
  assert.equal(revokeOwn.status, 200);
  assert.equal(revokeOwn.headers.getSetCookie().length, 2);
  for (const header of revokeOwn.headers.getSetCookie()) assert.match(header, /Expires=Thu, 01 Jan 1970/);

  const changePw = await fetch(`${base}/change-password`, {
    method: 'POST', headers: { ...webHeaders, cookie: login2Cookie, Authorization: `Bearer ${login2Data.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ old_password: PASSWORD, new_password: 'new-valid-password-123' }),
  });
  assert.equal(changePw.status, 200);
  assert.equal(changePw.headers.getSetCookie().length, 2);
  for (const header of changePw.headers.getSetCookie()) assert.match(header, /Expires=Thu, 01 Jan 1970/);
});

test('S1-02/04/05: refresh passes explicit grace interval (-1 second default), web refresh includes user_info, and LAN HTTP cookies omit Secure in dev but enforce Secure in prod', async (t) => {
  const { createApp } = require('../src/app/app');
  const { once } = require('node:events');

  // 1. Default strict reuse grace ('-1 second') and configurable positive grace ('5 seconds')
  const strict = fixture();
  const l1 = await strict.auth.service.login({ username: 'fixture', password: PASSWORD });
  const r1 = await strict.auth.service.refreshToken({ refresh_token: l1.refresh_token }, { ip: '198.51.100.4' });
  assert.equal(strict.state.rotated[0].length, 4);
  assert.equal(strict.state.rotated[0][3], '-1 second');
  assert.equal(Object.hasOwn(r1, 'user_info'), false);

  const customGraceAuth = createAuthModule({ pool: strict.pool, jwtSecret: SECRET, refreshReuseGraceSeconds: 5 });
  await customGraceAuth.service.refreshToken({ refresh_token: r1.refresh_token }, { ip: '198.51.100.4' });
  assert.equal(strict.state.rotated[1][3], '5 seconds');

  // 2. Development mode over non-localhost LAN Host header without TLS omits Secure cookie attribute, and web refresh returns user_info
  const devFixture = fixture();
  const devServer = createApp({
    pool: devFixture.pool, databaseWriteEnabled: true, nodeEnv: 'development', webSessionCookieSecure: 'auto',
    authConfig: { jwtSecret: SECRET, patientSignupRoleId: '4' },
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => devServer.close(resolve)));
  await once(devServer, 'listening');
  const devPort = devServer.address().port;

  // Use http.request so we can send a non-localhost Host header (simulating LAN HTTP access)
  const http = require('node:http');
  const lanPost = (port, path, body, headers = {}) => new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: `/api/v1/auth${path}`, method: 'POST',
      headers: { Host: `192.168.1.25:${port}`, 'Content-Type': 'application/json', 'X-Mayday-Web-Session': '1', ...headers },
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, cookies: res.headers['set-cookie'] || [], json: JSON.parse(raw) }));
    });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });

  const devLogin = await lanPost(devPort, '/login', { username: 'fixture', password: PASSWORD });
  assert.equal(devLogin.status, 200);
  assert.equal(devLogin.cookies.length, 2);
  for (const cookie of devLogin.cookies) {
    assert.doesNotMatch(cookie, /;\s*Secure\b/i, `Dev LAN HTTP cookie must not set Secure: ${cookie}`);
  }
  const devCookieHeader = devLogin.cookies.map((c) => c.split(';')[0]).join('; ');
  const devRefresh = await lanPost(devPort, '/refresh-token', {}, { Cookie: devCookieHeader });
  assert.equal(devRefresh.status, 200);
  assert.equal(devRefresh.json.data.can_refresh, true);
  assert.equal(devRefresh.json.data.user_info?.account_id, '12');
  assert.equal(Object.hasOwn(devRefresh.json.data, 'refresh_token'), false);

  // 3. Production mode always enforces Secure on web cookies
  const prodFixture = fixture();
  const prodServer = createApp({
    pool: prodFixture.pool, databaseWriteEnabled: true, nodeEnv: 'production', webSessionCookieSecure: 'auto',
    authConfig: { jwtSecret: SECRET, patientSignupRoleId: '4' },
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => prodServer.close(resolve)));
  await once(prodServer, 'listening');
  const prodLogin = await lanPost(prodServer.address().port, '/login', { username: 'fixture', password: PASSWORD });
  assert.equal(prodLogin.status, 200);
  for (const cookie of prodLogin.cookies) {
    assert.match(cookie, /;\s*Secure\b/i, `Prod cookie must enforce Secure: ${cookie}`);
  }
});

test('Final review #3 & #5: GET /web-session sets X-Mayday-Web-Refreshable only when refresh cookie exists with expired access, and POST /logout revokes & clears cookies even with an expired validly-signed JWT', async (t) => {
  const { createApp } = require('../src/app/app');
  const { once } = require('node:events');
  const f = fixture();
  const server = createApp({ pool: f.pool, databaseWriteEnabled: true, authConfig: { jwtSecret: SECRET, patientSignupRoleId: '4' } }).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const webHeaders = { 'X-Mayday-Web-Session': '1' };

  // 1. Unauthenticated GET /web-session -> 401 WITHOUT X-Mayday-Web-Refreshable
  const noCookie = await fetch(`${base}/web-session`, { headers: webHeaders });
  assert.equal(noCookie.status, 401);
  assert.equal(noCookie.headers.get('x-mayday-web-refreshable'), null);

  // Login to establish valid session and craft an expired JWT for the exact same session & credential_version
  const loginRes = await fetch(`${base}/login`, {
    method: 'POST', headers: { ...webHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'fixture', password: PASSWORD }),
  });
  const loginData = (await loginRes.json()).data;
  const loginCookies = loginRes.headers.getSetCookie().map((h) => h.split(';')[0]);
  const refreshCookieOnly = loginCookies.find((c) => c.startsWith('mayday_web_refresh='));
  const claims = jwt.verify(loginData.token, SECRET);
  const expiredJwt = jwt.sign(
    { credential_version: claims.credential_version, sid: claims.sid },
    SECRET,
    { algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients', subject: claims.sub, expiresIn: -60 },
  );
  const expiredCookies = `mayday_web_access=${expiredJwt}; ${refreshCookieOnly}`;

  // 2. Expired access cookie + valid refresh cookie -> 401 WITH X-Mayday-Web-Refreshable: 1
  const expiredRes = await fetch(`${base}/web-session`, { headers: { ...webHeaders, cookie: expiredCookies } });
  assert.equal(expiredRes.status, 401);
  assert.equal(expiredRes.headers.get('x-mayday-web-refreshable'), '1');

  // 3. Revoked session (active: false) with unexpired JWT -> 401 WITHOUT X-Mayday-Web-Refreshable
  f.state.active = false;
  const revokedRes = await fetch(`${base}/web-session`, { headers: { ...webHeaders, cookie: loginCookies.join('; ') } });
  assert.equal(revokedRes.status, 401);
  assert.equal(revokedRes.headers.get('x-mayday-web-refreshable'), null);
  f.state.active = true;

  // 4. POST /logout with expired validly-signed JWT revokes the active session and clears HttpOnly cookies
  const logoutExpired = await fetch(`${base}/logout`, {
    method: 'POST',
    headers: { ...webHeaders, cookie: expiredCookies, Authorization: `Bearer ${expiredJwt}` },
  });
  assert.equal(logoutExpired.status, 200);
  assert.equal(f.state.revoked.length, 1);
  const cleared = logoutExpired.headers.getSetCookie();
  assert.equal(cleared.length, 2);
  for (const h of cleared) assert.match(h, /Expires=Thu, 01 Jan 1970/);

  // 5. Forged/wrong-secret JWT on POST /logout still returns 401 and does not revoke
  const forged = jwt.sign({ credential_version: claims.credential_version, sid: claims.sid }, 'wrong-secret-at-least-32-bytes-long!!', {
    algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients', subject: claims.sub, expiresIn: 60,
  });
  const badLogout = await fetch(`${base}/logout`, {
    method: 'POST',
    headers: { ...webHeaders, Authorization: `Bearer ${forged}` },
  });
  assert.equal(badLogout.status, 401);
  assert.equal(f.state.revoked.length, 1);
});
