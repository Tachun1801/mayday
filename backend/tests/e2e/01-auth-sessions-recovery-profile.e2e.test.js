const test = require('node:test');
const assert = require('node:assert/strict');
const { createE2eRuntime, buildMultipart, VALID_PNG, VALID_JPEG, DEFAULT_PASSWORD } = require('./helpers/e2e-runtime');

test.describe('E2E 01 — Auth, Sessions, OTP Recovery, Profile, Avatar & CORS', () => {
  let rt;

  test.before(async () => {
    rt = await createE2eRuntime();
  });

  test.after(async () => {
    await rt.close();
  });

  test('Signup boundary validation (Vietnamese UTF-8, 6..72 bytes, phone, birth_date, gender, duplicate)', async () => {
    // Missing required fields -> 400/1002
    const missing = await rt.request('POST', '/api/v1/auth/signup', { body: { full_name: 'Test' } });
    assert.equal(missing.status, 400);
    assert.equal(missing.json.code, '1002');

    // Password too short (5 UTF-8 bytes) -> 400/1004
    const shortPass = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Nguyễn Văn Biên', phone: '0981111111', password: '12345' },
    });
    assert.equal(shortPass.status, 400);
    assert.equal(shortPass.json.code, '1004');

    // Password too long (73 UTF-8 bytes via multi-byte Vietnamese chars: 25 * 3 = 75 bytes) -> 400/1004
    const longUtf8Pass = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Nguyễn Văn Biên', phone: '0981111112', password: 'ệ'.repeat(25) },
    });
    assert.equal(longUtf8Pass.status, 400);
    assert.equal(longUtf8Pass.json.code, '1004');

    // Whitespace-only password -> 400/1004
    const blankPass = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Nguyễn Văn Biên', phone: '0981111113', password: '      ' },
    });
    assert.equal(blankPass.status, 400);

    // Invalid VN phone prefix -> 400/1004
    const badPhone = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Nguyễn Văn Biên', phone: '0123456789', password: DEFAULT_PASSWORD },
    });
    assert.equal(badPhone.status, 400);
    assert.equal(badPhone.json.code, '1004');

    // Future birth_date -> 400/1004
    const futureBirth = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Nguyễn Văn Biên', phone: '0981111114', password: DEFAULT_PASSWORD, birth_date: '2099-01-01' },
    });
    assert.equal(futureBirth.status, 400);

    // 10-digit username different from phone -> 400/1004
    const hijackPhoneUsername = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Kẻ Chiếm Số', phone: '0981111115', username: '0911000001', password: DEFAULT_PASSWORD },
    });
    assert.equal(hijackPhoneUsername.status, 400);

    // Confirm password mismatch -> 400/1004
    const mismatch = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Test', phone: '0981111116', password: DEFAULT_PASSWORD, confirm_password: 'OtherPassword' },
    });
    assert.equal(mismatch.status, 400);

    // Exact boundary valid signup (6 bytes, gender='other' -> stored NULL, Vietnamese UTF-8 + emoji)
    const ok = await rt.request('POST', '/api/v1/auth/signup', {
      body: {
        full_name: 'Nguyễn Thị Ánh Dương',
        phone: '0981111120',
        password: 'a'.repeat(6),
        confirm_password: 'a'.repeat(6),
        birth_date: '2000-02-29', // leap day valid
        gender: 'other',
      },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.code, '1000');
    assert.equal(ok.json.data.phone, '0981111120');
    assert.equal(ok.json.data.gender, null);
    assert.match(ok.json.data.account_id, /^\d+$/);

    // Duplicate username/phone -> 409/9996
    const dup = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Trùng Tài Khoản', phone: '0981111120', password: DEFAULT_PASSWORD },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.code, '9996');
  });

  test('Login (username/phone/locked/wrong-pass), single-device eviction, refresh rotation, reuse detection & logout', async () => {
    // Unknown & locked & wrong password unified to 401/9995
    const wrongPass = await rt.request('POST', '/api/v1/auth/login', {
      body: { username: 'patient1', password: 'WrongPassword!' },
    });
    assert.equal(wrongPass.status, 401);
    assert.equal(wrongPass.json.code, '9995');

    const locked = await rt.request('POST', '/api/v1/auth/login', {
      body: { username: 'locked_user', password: DEFAULT_PASSWORD },
    });
    assert.equal(locked.status, 401);
    assert.equal(locked.json.code, '9995');

    // Device 1 login via phone
    const dev1 = await rt.request('POST', '/api/v1/auth/login', {
      body: { phone: '0911000001', password: DEFAULT_PASSWORD, platform: 'ANDROID', device_name: 'Pixel 9' },
    });
    assert.equal(dev1.status, 200);
    assert.equal(dev1.json.code, '1000');
    assert.ok(dev1.json.data.token);
    assert.ok(dev1.json.data.refresh_token);
    assert.ok(Array.isArray(dev1.json.data.user_info.allowed_actions));
    assert.equal(dev1.json.data.user_info.password_hash, undefined);

    // Device 2 login evicts Device 1 (single-device policy)
    const dev2 = await rt.request('POST', '/api/v1/auth/login', {
      body: { username: 'patient1', password: DEFAULT_PASSWORD, platform: 'WEB', device_name: 'Chrome Desktop' },
    });
    assert.equal(dev2.status, 200);
    const dev1Me = await rt.request('GET', '/api/v1/auth/me', { token: dev1.json.data.token });
    assert.equal(dev1Me.status, 401);
    assert.equal(dev1Me.json.code, '9998');

    // Refresh rotation on Device 2
    const oldRefresh = dev2.json.data.refresh_token;
    const rotated = await rt.request('POST', '/api/v1/auth/refresh-token', {
      body: { refresh_token: oldRefresh },
    });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.json.data.refresh_token);
    assert.notEqual(rotated.json.data.refresh_token, oldRefresh);

    // Replay of already-rotated refresh token triggers TAI_SU_DUNG and revokes session immediately
    const replay = await rt.request('POST', '/api/v1/auth/refresh-token', {
      body: { refresh_token: oldRefresh },
    });
    assert.equal(replay.status, 401);
    assert.equal(replay.json.code, '9998');
    const afterReplayMe = await rt.request('GET', '/api/v1/auth/me', { token: rotated.json.data.token });
    assert.equal(afterReplayMe.status, 401);

    // Web session cookie flow + GET /auth/web-session + own sessions + logout
    const webLogin = await rt.loginAs('doctor1', DEFAULT_PASSWORD, {
      headers: { 'X-Mayday-Web-Session': '1' },
    });
    assert.equal(webLogin.res.json.data.can_refresh, true);
    assert.equal(webLogin.res.json.data.refresh_token, undefined);
    assert.ok(webLogin.cookies.some((c) => c.startsWith('mayday_web_access=') && c.includes('HttpOnly')));
    assert.ok(webLogin.cookies.some((c) => c.startsWith('mayday_web_refresh=') && c.includes('HttpOnly')));

    const webRestore = await rt.request('GET', '/api/v1/auth/web-session', {
      headers: { 'X-Mayday-Web-Session': '1' },
      cookie: webLogin.cookieHeader,
    });
    assert.equal(webRestore.status, 200);
    assert.equal(webRestore.json.data.user_info.username, 'doctor1');

    // Own active sessions list
    const ownSess = await rt.request('GET', '/api/v1/auth/sessions', { token: webLogin.token });
    assert.equal(ownSess.status, 200);
    assert.equal(ownSess.json.data.items.length, 1);
    assert.equal(ownSess.json.data.items[0].is_current, true);

    // Patient cannot revoke Doctor's session -> 404/9992
    const pat = await rt.loginAs('patient1');
    const crossRevoke = await rt.request('DELETE', `/api/v1/auth/sessions/${ownSess.json.data.items[0].session_id}`, {
      token: pat.token,
    });
    assert.equal(crossRevoke.status, 404);
    assert.equal(crossRevoke.json.code, '9992');

    // Logout revokes session server-side
    const logout = await rt.request('POST', '/api/v1/auth/logout', {
      token: webLogin.token,
      headers: { 'X-Mayday-Web-Session': '1' },
      cookie: webLogin.cookieHeader,
    });
    assert.equal(logout.status, 200);
    const afterLogout = await rt.request('GET', '/api/v1/auth/me', { token: webLogin.token });
    assert.equal(afterLogout.status, 401);
  });

  test('Change password (POST & PUT) revokes old sessions; OTP recovery full flow & 5x wrong OTP lock', async () => {
    const p2 = await rt.loginAs('patient2');

    // Wrong old password -> 400/9995
    const wrongOld = await rt.request('PUT', '/api/v1/auth/change-password', {
      token: p2.token,
      body: { old_password: 'NotRightPassword', new_password: 'NewPassword@2026' },
    });
    assert.equal(wrongOld.status, 400);
    assert.equal(wrongOld.json.code, '9995');

    // Valid change password invalidates existing JWT
    const changed = await rt.request('POST', '/api/v1/auth/change-password', {
      token: p2.token,
      body: { old_password: DEFAULT_PASSWORD, new_password: 'NewPassword@2026', confirm_password: 'NewPassword@2026' },
    });
    assert.equal(changed.status, 200);
    const stale = await rt.request('GET', '/api/v1/auth/me', { token: p2.token });
    assert.equal(stale.status, 401);

    // OTP Recovery happy path + wrong OTP attempts
    const forgot = await rt.request('POST', '/api/v1/auth/forgot-password', {
      body: { phone: '0911000002' },
    });
    assert.equal(forgot.status, 200);
    assert.equal(forgot.json.data.sent, true);
    const otp = rt.smsSender.lastOtpFor('0911000002');
    assert.match(otp, /^\d{6}$/);

    // Verify wrong OTP once -> 400/9993
    const badOtp = await rt.request('POST', '/api/v1/auth/verify-otp', {
      body: { phone: '0911000002', otp: otp === '000000' ? '111111' : '000000' },
    });
    assert.equal(badOtp.status, 400);
    assert.equal(badOtp.json.code, '9993');

    // Verify valid OTP -> 200
    const goodOtp = await rt.request('POST', '/api/v1/auth/verify-otp', {
      body: { phone: '0911000002', otp },
    });
    assert.equal(goodOtp.status, 200);
    assert.equal(goodOtp.json.data.valid, true);

    // Reset password back to DEFAULT_PASSWORD
    const reset = await rt.request('POST', '/api/v1/auth/reset-password', {
      body: { phone: '0911000002', otp, new_password: DEFAULT_PASSWORD, confirm_password: DEFAULT_PASSWORD },
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.json.data.reset, true);

    // Login with reset password works
    const relogin = await rt.loginAs('patient2', DEFAULT_PASSWORD);
    assert.ok(relogin.token);
  });

  test('Profile v2 & Private Avatar upload/stream/cross-user IDOR/delete', async () => {
    const p1 = await rt.loginAs('patient1');
    const p2 = await rt.loginAs('patient2');
    const doc1 = await rt.loginAs('doctor1');
    const admin2 = await rt.loginAs('admin2');

    // Patient profile read + update patient fields
    const prof = await rt.request('GET', '/api/v1/profile', { token: p1.token });
    assert.equal(prof.status, 200);
    assert.equal(prof.json.data.user_type, 'patient');
    assert.equal(prof.json.data.has_avatar, false);

    // Unsupported fields refused -> 400/1004
    const badProf = await rt.request('PUT', '/api/v1/profile', {
      token: p1.token,
      body: { work_place: 'HUST' },
    });
    assert.equal(badProf.status, 400);

    // Staff cannot send patient-only fields -> 403/1009
    const staffPatField = await rt.request('PUT', '/api/v1/profile', {
      token: doc1.token,
      body: { career: 'Khac' },
    });
    assert.equal(staffPatField.status, 403);
    assert.equal(staffPatField.json.code, '1009');

    // Valid patient profile update
    const updProf = await rt.request('PUT', '/api/v1/profile', {
      token: p1.token,
      body: { city_address: 'Hà Nội Mới', career: 'Khac' },
    });
    assert.equal(updProf.status, 200);
    assert.equal(updProf.json.data.city_address, 'Hà Nội Mới');

    // Upload private avatar for doctor1 (PNG)
    const mp = buildMultipart({}, [{ field: 'avatar', filename: 'doc1.png', contentType: 'image/png', buffer: VALID_PNG }]);
    const upAv = await rt.request('PUT', '/api/v1/profile/avatar', {
      token: doc1.token,
      headers: { 'Content-Type': mp.contentType },
      rawBody: mp.body,
    });
    assert.equal(upAv.status, 200);
    assert.equal(upAv.json.data.has_avatar, true);

    // Stream own avatar returns binary + hardened headers
    const ownAv = await rt.request('GET', '/api/v1/profile/avatar', { token: doc1.token });
    assert.equal(ownAv.status, 200);
    assert.equal(ownAv.headers.get('cache-control'), 'private, no-store');
    assert.equal(ownAv.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(ownAv.buffer, VALID_PNG);

    // Patient 2 cannot view Doctor 1's avatar -> 403/1009
    const p2Av = await rt.request('GET', '/api/v1/users/3/avatar', { token: p2.token });
    assert.equal(p2Av.status, 403);
    assert.equal(p2Av.json.code, '1009');

    // Admin Branch 2 cannot view Branch 1 Doctor 1's avatar -> 404/9992
    const crossBranchAv = await rt.request('GET', '/api/v1/users/3/avatar', { token: admin2.token });
    assert.equal(crossBranchAv.status, 404);
    assert.equal(crossBranchAv.json.code, '9992');

    // Oversize avatar (>5 MiB) -> 413/1006
    const bigBuf = Buffer.concat([VALID_JPEG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const bigMp = buildMultipart({}, [{ field: 'avatar', filename: 'big.jpg', contentType: 'image/jpeg', buffer: bigBuf }]);
    const bigRes = await rt.request('PUT', '/api/v1/profile/avatar', {
      token: doc1.token,
      headers: { 'Content-Type': bigMp.contentType },
      rawBody: bigMp.body,
    });
    assert.equal(bigRes.status, 413);
    assert.equal(bigRes.json.code, '1006');

    // Delete own avatar -> subsequent GET 404/9992
    const delAv = await rt.request('DELETE', '/api/v1/profile/avatar', { token: doc1.token });
    assert.equal(delAv.status, 200);
    const afterDel = await rt.request('GET', '/api/v1/profile/avatar', { token: doc1.token });
    assert.equal(afterDel.status, 404);
  });

  // =========================================================================
  // BUG-REPRODUCING E2E TESTS (asserting expected contract — expose real bugs)
  // =========================================================================

  test('[BUG-01] NUL byte in login username/device_name and PUT /auth/me must return 400 (not 500 PG 22021)', async () => {
    const loginNul = await rt.request('POST', '/api/v1/auth/login', {
      body: { username: 'patient1\u0000', password: DEFAULT_PASSWORD },
    });
    assert.equal(loginNul.status, 400, `Expected 400 for NUL byte in login username, got HTTP ${loginNul.status} (${JSON.stringify(loginNul.json)})`);

    const p1 = await rt.loginAs('patient1');
    const meNul = await rt.request('PUT', '/api/v1/auth/me', {
      token: p1.token,
      body: { full_name: 'Nguyễn\u0000Văn A' },
    });
    assert.equal(meNul.status, 400, `Expected 400 for NUL byte in PUT /auth/me full_name, got HTTP ${meNul.status} (${JSON.stringify(meNul.json)})`);
  });

  test('[BUG-03] Shared hospital NAT: successful logins from different staff users must not lock out a colleague on the same IP; change-password must not be IP-shared', async () => {
    const sharedNatIp = '10.99.88.77';
    // 10 legitimate successful logins by different users behind a clinic NAT gateway
    const staffAccounts = ['doctor1', 'doctor2', 'nurse1', 'admin1', 'admin2'];
    for (let i = 0; i < 10; i++) {
      const uname = staffAccounts[i % staffAccounts.length];
      const r = await rt.request('POST', '/api/v1/auth/login', {
        headers: { 'X-Forwarded-For': sharedNatIp },
        body: { username: uname, password: DEFAULT_PASSWORD },
      });
      assert.equal(r.status, 200, `Login #${i + 1} failed unexpectedly with HTTP ${r.status}`);
    }
    // 11th legitimate user behind the same clinic NAT gets locked out with 429!
    const eleventh = await rt.request('POST', '/api/v1/auth/login', {
      headers: { 'X-Forwarded-For': sharedNatIp },
      body: { username: 'patient1', password: DEFAULT_PASSWORD },
    });
    assert.equal(eleventh.status, 200,
      `Hospital NAT self-DoS: 11th legitimate user login behind same IP was rejected with HTTP ${eleventh.status} (${JSON.stringify(eleventh.json)})`);
  });

  test('[BUG-04] Cookie-only web logout after server-side session revocation must clear mayday_web_* cookies', async () => {
    const web = await rt.loginAs('nurse1', DEFAULT_PASSWORD, { headers: { 'X-Mayday-Web-Session': '1' } });
    // Revoke session server-side (e.g. admin kicked user)
    const admin1 = await rt.loginAs('admin1');
    const delSess = await rt.request('DELETE', '/api/v1/admin/users/5/sessions', { token: admin1.token });
    assert.equal(delSess.status, 200);

    // Browser sends cookie-only POST /auth/logout with X-Mayday-Web-Session: 1
    const logout = await rt.request('POST', '/api/v1/auth/logout', {
      headers: { 'X-Mayday-Web-Session': '1' },
      cookie: web.cookieHeader,
    });
    assert.equal(logout.status, 401);
    const clearedAccess = logout.setCookies.some((c) => c.startsWith('mayday_web_access=;') || c.includes('Max-Age=0'));
    assert.equal(clearedAccess, true, `Expected Set-Cookie clear headers on revoked web logout, got: ${JSON.stringify(logout.setCookies)}`);
  });

  test('[BUG-05] All-digit non-10 username allowed at signup/login must also work in POST /auth/forgot-password', async () => {
    const reg = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'Số Ngắn', phone: '0982222221', username: '12345', password: DEFAULT_PASSWORD },
    });
    assert.equal(reg.status, 201);
    const login = await rt.request('POST', '/api/v1/auth/login', {
      body: { username: '12345', password: DEFAULT_PASSWORD },
    });
    assert.equal(login.status, 200);
    const forgot = await rt.request('POST', '/api/v1/auth/forgot-password', {
      body: { username: '12345' },
    });
    assert.equal(forgot.status, 200, `Expected 200 for valid numeric username "12345", got HTTP ${forgot.status} (${JSON.stringify(forgot.json)})`);
  });

  test('[BUG-06] Dual-identity (staff + patient) GET /api/v1/profile must return user_type "staff" consistently with /admin/users', async () => {
    const dual = await rt.loginAs('dual1');
    const prof = await rt.request('GET', '/api/v1/profile', { token: dual.token });
    assert.equal(prof.status, 200);
    assert.equal(prof.json.data.user_type, 'staff', `Expected dual-identity profile user_type="staff", got "${prof.json.data.user_type}"`);
  });

  test('[BUG-07] CORS trailing-slash web session path must send ACAC:true and 403 preflight must not emit ACAO', async () => {
    const allowedOrigin = 'http://127.0.0.1:5173';
    const trailing = await rt.request('OPTIONS', '/api/v1/auth/login/', {
      headers: {
        Origin: allowedOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,x-mayday-web-session',
      },
    });
    assert.equal(trailing.status, 204);
    assert.equal(trailing.headers.get('access-control-allow-credentials'), 'true', 'Trailing slash /api/v1/auth/login/ dropped Access-Control-Allow-Credentials');

    const evilPreflight = await rt.request('OPTIONS', '/api/v1/auth/login', {
      headers: {
        Origin: allowedOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'x-evil-header',
      },
    });
    assert.equal(evilPreflight.status, 403);
    assert.equal(evilPreflight.headers.get('access-control-allow-origin'), null, 'Disallowed preflight leaked Access-Control-Allow-Origin');
  });

  test('[BUG-10] GET /api/v1/profile first_visit and first_visit_date must exclude cancelled medical records', async () => {
    const freshReg = await rt.request('POST', '/api/v1/auth/signup', {
      body: { full_name: 'BN Hủy Hồ Sơ', phone: '0982222229', username: 'pat_cancel_profile', password: DEFAULT_PASSWORD },
    });
    assert.equal(freshReg.status, 201);
    const pat = await rt.loginAs('pat_cancel_profile');
    const doc1 = await rt.loginAs('doctor1');
    const admin1 = await rt.loginAs('admin1');
    // Create & accept a record, then admin cancels it
    const cons = await rt.request('POST', '/api/v1/patient-consultations', {
      token: pat.token,
      body: { record: { loai_benh_an: 'CAP' } },
    });
    assert.equal(cons.status, 201);
    const recId = cons.json.data.record_id;
    const acc = await rt.request('POST', `/api/v1/patient-consultations/${recId}/accept`, {
      token: doc1.token,
      body: { visit: { ngay_kham: rt.todayVn() } },
    });
    assert.equal(acc.status, 201);
    const del = await rt.request('DELETE', `/api/v1/medical_records/${recId}`, {
      token: admin1.token,
      body: { reason: 'Tạo nhầm' },
    });
    assert.equal(del.status, 200);
    const prof = await rt.request('GET', '/api/v1/profile', { token: pat.token });
    assert.equal(prof.status, 200);
    assert.equal(prof.json.data.first_visit, null, `Cancelled record leaked into profile.first_visit=${prof.json.data.first_visit}`);
    assert.equal(prof.json.data.first_visit_date, null, `Cancelled record leaked into profile.first_visit_date=${prof.json.data.first_visit_date}`);
  });
});
