const { createHash, createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const net = require('node:net');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { BCRYPT_COST, DUMMY_BCRYPT_HASH, isValidNewPassword } = require('../../shared/password-policy');
const { resolveAllowedActions } = require('../../config/auth');
const { isBigintId } = require('../../shared/ids');

const TOKEN_TTL_SECONDS = 900;
const PLATFORMS = ['ANDROID', 'IOS', 'WEB'];
const REFRESH_TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const newRefreshToken = () => randomBytes(32).toString('base64url');
const hashRefreshToken = (token) => createHash('sha256').update(token).digest();
const clientIp = (ip) => (typeof ip === 'string' && net.isIP(ip) ? ip : null);
const JWT_OPTIONS = { algorithm: 'HS256', issuer: 'mayday', audience: 'mayday-clients' };

function authError(status, code, message) {
  return Object.assign(new Error(message), { status, code, expose: true });
}

// Sheet `1.2 login`: "Nguyễn Văn A" is shown as "Nguyễn A" (first and last word).
function displayName(fullName) {
  const words = typeof fullName === 'string' ? fullName.trim().split(/\s+/).filter(Boolean) : [];
  return words.length > 2 ? `${words[0]} ${words.at(-1)}` : words.join(' ') || null;
}

function safeUserInfo(account, actionPermissions = {}) {
  const id = (value) => value == null ? null : String(value);
  const permissions = Array.isArray(account.permissions) ? [...new Set(account.permissions)] : [];
  return {
    user_id: id(account.account_id),
    display_name: displayName(account.full_name),
    account_id: id(account.account_id),
    person_id: id(account.person_id),
    username: account.username,
    full_name: account.full_name,
    phone: account.phone ?? null,
    birth_date: account.birth_date ?? null,
    gender: account.gender ?? null,
    role_id: id(account.role_id),
    role_name: account.role_name ?? null,
    role_display_name: account.role_display_name ?? null,
    branch_id: id(account.branch_id),
    department_id: id(account.department_id),
    room_id: id(account.room_id),
    staff_id: id(account.staff_id),
    patient_id: id(account.patient_id),
    has_avatar: Boolean(account.avatar_path),
    avatar_url: account.avatar_path && account.account_id ? `/api/v1/users/${account.account_id}/avatar` : null,
    permissions,
    allowed_actions: resolveAllowedActions(permissions, actionPermissions),
  };
}

async function verifyBcryptPassword(password, hash) {
  if (typeof hash !== 'string' || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    return false;
  }
  return bcrypt.compare(password, hash);
}

function validateProfilePatch(input) {
  const allowed = ['full_name', 'phone', 'birth_date', 'gender'];
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.keys(input).length ||
      !Object.keys(input).every((field) => allowed.includes(field))) {
    throw authError(400, '2003', 'Invalid parameter value');
  }
  const changes = { ...input };
  if (Object.hasOwn(changes, 'full_name')) {
    if (typeof changes.full_name !== 'string' || changes.full_name.includes('\0') || !changes.full_name.trim() || [...changes.full_name.trim()].length > 150) {
      throw authError(400, '2003', 'Invalid parameter value');
    }
    changes.full_name = changes.full_name.trim();
  }
  if (Object.hasOwn(changes, 'phone') && (typeof changes.phone !== 'string' || !/^\d{10}$/.test(changes.phone))) {
    throw authError(400, '2004', 'Invalid phone number format');
  }
  if (Object.hasOwn(changes, 'gender') && changes.gender !== null && !['Nam', 'Nu'].includes(changes.gender)) {
    throw authError(400, '2003', 'Invalid parameter value');
  }
  if (Object.hasOwn(changes, 'birth_date') && changes.birth_date !== null) {
    const value = changes.birth_date;
    const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
    if (!date || Number.isNaN(date.getTime()) || value.startsWith('0000') || date.toISOString().slice(0, 10) !== value || value > new Date().toISOString().slice(0, 10)) {
      throw authError(400, '2006', 'Invalid date format');
    }
  }
  return changes;
}

function createAuthService({ repository, jwtSecret, passwordVerifier = verifyBcryptPassword, actionPermissions = {}, refreshReuseGraceSeconds = 0 }) {
  if (typeof jwtSecret !== 'string' || Buffer.byteLength(jwtSecret) < 32) {
    throw new Error('Authentication requires a JWT secret of at least 32 bytes');
  }
  const version = (account) => createHmac('sha256', jwtSecret)
    .update(`${account.account_id}:${account.password_hash}`).digest('hex');

  async function currentAccount(accountId) {
    if (!isBigintId(accountId)) {
      throw authError(401, '3001', 'Token is invalid');
    }
    const account = await repository.findByAccountId(accountId);
    if (!account || account.is_active !== true) throw authError(401, '3001', 'Token is invalid');
    return account;
  }

  function accessResponse(account, sessionId) {
    const token = jwt.sign({ credential_version: version(account), sid: String(sessionId) }, jwtSecret, {
      ...JWT_OPTIONS, subject: String(account.account_id), expiresIn: TOKEN_TTL_SECONDS,
    });
    return { token, expired: String(TOKEN_TTL_SECONDS), expires_in: TOKEN_TTL_SECONDS };
  }

  async function authenticate(token, { ignoreExpiration = false } = {}) {
    let claims;
    try {
      claims = jwt.verify(token, jwtSecret, {
        algorithms: ['HS256'], issuer: JWT_OPTIONS.issuer, audience: JWT_OPTIONS.audience, ignoreExpiration,
      });
    } catch (error) {
      if (error.name === 'TokenExpiredError') throw authError(401, '3002', 'Token expired');
      throw authError(401, '3001', 'Token is invalid');
    }
    // Tokens without a session id predate session tracking and are rejected.
    if (!isBigintId(claims.sid)) {
      throw authError(401, '3001', 'Token is invalid');
    }
    const account = await currentAccount(claims.sub);
    const currentVersion = version(account);
    const claimedVersion = claims.credential_version;
    if (typeof claimedVersion !== 'string' || !/^[a-f0-9]{64}$/.test(claimedVersion) ||
        !timingSafeEqual(Buffer.from(currentVersion), Buffer.from(claimedVersion))) {
      throw authError(401, '3001', 'Token is invalid');
    }
    if (!await repository.isSessionActive(claims.sid)) throw authError(401, '3001', 'Token is invalid');
    return { principal: safeUserInfo(account, actionPermissions), sessionId: claims.sid, expiresAt: claims.exp };
  }

  return {
    authenticate,
    async login(input, { ip, webSession = false } = {}) {
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          !Object.keys(input).every((key) => ['phone', 'username', 'password', 'platform', 'device_name'].includes(key))) {
        throw authError(400, '2003', 'Invalid parameter value');
      }
      // Sheet `1.2 login` logs in with `phone`; `username` stays valid for accounts created before phone login.
      const login = input.phone ?? input.username;
      if (login == null || login === '' || input.password == null || input.password === '') throw authError(400, '2001', 'Missing required parameter');
      if (typeof login !== 'string' || typeof input.password !== 'string') throw authError(400, '2002', 'Invalid parameter type');
      if (login.includes('\0') || !login.trim() || [...login.trim()].length > 100 || Buffer.byteLength(input.password) > 72) throw authError(400, '2003', 'Invalid parameter value');
      if (input.phone != null && !/^\d{10}$/.test(input.phone.trim())) throw authError(400, '2004', 'Invalid phone number format');
      // Optional extension beyond the Sheet (which has no device field): the session table requires a platform.
      if (input.platform != null && !PLATFORMS.includes(input.platform)) throw authError(400, '2003', 'Invalid parameter value');
      if (input.device_name != null && (typeof input.device_name !== 'string' || input.device_name.includes('\0') || !input.device_name.trim() || [...input.device_name.trim()].length > 150)) {
        throw authError(400, '2003', 'Invalid parameter value');
      }
      const identifier = login.trim();
      const byName = await repository.findByUsername(identifier);
      let account = byName;
      if (input.phone != null) {
        // nguoi.so_dien_thoai is not UNIQUE and a username may look like someone else's phone. Resolve only when exactly
        // one account can be meant; otherwise ask the caller to sign in with a username.
        const activeByName = byName?.is_active === true ? byName : null;
        const byPhone = await repository.findActiveByPhone(identifier);
        const candidates = [activeByName, ...byPhone].filter(Boolean)
          .filter((item, index, all) => all.findIndex((other) => other.account_id === item.account_id) === index);
        if (candidates.length > 1) {
          const exact = candidates.filter((item) => item.username?.toLowerCase() === identifier && item.phone === identifier);
          if (exact.length !== 1) throw authError(400, '2003', 'Phone number matches several accounts; sign in with username');
          account = exact[0];
        } else {
          account = byPhone.length === 0 ? null : (candidates[0] || null);
        }
      } else if ((!byName || byName.is_active !== true) && /^\d{10}$/.test(identifier)) {
        // Legacy/web client sending a phone number in `username`: fall back to active phone lookup when no active exact username matches.
        const byPhone = await repository.findActiveByPhone(identifier);
        if (byPhone.length > 1) throw authError(400, '2003', 'Phone number matches several accounts; sign in with username');
        account = byPhone[0] || null;
      }
      const passwordMatches = await passwordVerifier(input.password, account?.password_hash || DUMMY_BCRYPT_HASH);
      if (!account || account.is_active !== true || !passwordMatches) throw authError(401, '3008', 'Invalid credentials');
      const refreshToken = newRefreshToken();
      let sessionId;
      try {
        sessionId = await repository.createSession(account.account_id, hashRefreshToken(refreshToken), input.platform ?? 'WEB',
          input.device_name?.trim() ?? null, clientIp(ip), account.person_id, account.password_hash);
      } catch (error) {
        // The DB function raises a plain exception (P0001) when the account is missing or locked.
        if (error?.code === 'P0001') throw authError(401, '3008', 'Invalid credentials');
        throw error;
      }
      if (sessionId === null) throw authError(401, '3008', 'Invalid credentials');
      return { ...accessResponse(account, sessionId), refresh_token: refreshToken, user_info: safeUserInfo(account, actionPermissions),
        ...(webSession ? { web_session_id: String(sessionId) } : {}) };
    },
    async refreshToken(input, { ip, webSession = false } = {}) {
      if (input == null) throw authError(400, '2001', 'Missing required parameter');
      if (typeof input !== 'object' || Array.isArray(input)) throw authError(400, '2002', 'Invalid parameter type');
      if (!Object.keys(input).every((key) => key === 'refresh_token')) throw authError(400, '2003', 'Invalid parameter value');
      if (input.refresh_token == null || input.refresh_token === '') throw authError(400, '2001', 'Missing required parameter');
      if (typeof input.refresh_token !== 'string') throw authError(400, '2002', 'Invalid parameter type');
      // Slide 2: a forged or malformed refresh token is "Token is invalid" (9998), not a bad parameter.
      if (!REFRESH_TOKEN_SHAPE.test(input.refresh_token)) throw authError(401, '3001', 'Token is invalid');
      const replacement = newRefreshToken();
      const replacementHash = hashRefreshToken(replacement);
      const status = await repository.rotateRefreshToken(hashRefreshToken(input.refresh_token), replacementHash, clientIp(ip), refreshReuseGraceSeconds);
      if (status === 'HET_HAN') throw authError(401, '3002', 'Token expired');
      if (status === 'DA_THU_HOI') throw authError(401, '3001', 'Session was revoked or signed in on another device');
      if (status !== 'OK') throw authError(401, '3001', 'Token is invalid'); // KHONG_HOP_LE, TAI_SU_DUNG
      const session = await repository.findSessionByTokenHash(replacementHash);
      if (!session) throw authError(401, '3001', 'Token is invalid');
      const account = await currentAccount(session.account_id);
      return { ...accessResponse(account, session.session_id), refresh_token: replacement,
        ...(webSession ? { web_session_id: String(session.session_id), user_info: safeUserInfo(account, actionPermissions) } : {}) };
    },
    async logout(auth, sessionId) {
      let revoked;
      try {
        revoked = await repository.revokeSession(sessionId, auth.account_id, auth.person_id);
      } catch (error) {
        if (error?.code === 'P0001') throw authError(403, '3101', 'Permission denied');
        throw error;
      }
      if (!revoked) throw authError(401, '3001', 'Token is invalid');
      return {};
    },
    async authenticateToken(token) {
      return (await authenticate(token)).principal;
    },
    async loadPrincipal(accountId) {
      return safeUserInfo(await currentAccount(accountId), actionPermissions);
    },
    async updateOwnProfile(accountId, input) {
      const changes = validateProfilePatch(input);
      const account = await currentAccount(accountId);
      let updated;
      try {
        updated = await repository.updatePerson(account.person_id, account.account_id, changes);
      } catch (error) {
        if (error?.code === '23514') {
          if (error?.constraint === 'ck_nguoi_ngay_sinh') throw authError(400, '2006', 'Invalid date format');
          throw authError(400, '2003', 'Invalid parameter value');
        }
        throw error;
      }
      if (!updated) throw authError(401, '3001', 'Token is invalid');
      return { user_info: safeUserInfo(await currentAccount(accountId), actionPermissions) };
    },
    async changePassword(accountId, input) {
      if (input && typeof input === 'object' && !Array.isArray(input) &&
          ['old_password', 'new_password'].some((field) => input[field] === undefined || input[field] === null || input[field] === '')) {
        throw authError(400, '2001', 'Missing required parameter');
      }
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          !Object.keys(input).every((field) => ['old_password', 'new_password', 'confirm_password'].includes(field)) ||
          (input.confirm_password !== undefined && input.confirm_password !== input.new_password) ||
          typeof input.old_password !== 'string' || !input.old_password || Buffer.byteLength(input.old_password) > 72 ||
          !isValidNewPassword(input.new_password)) {
        throw authError(400, '2003', 'Invalid parameter value');
      }
      const account = await currentAccount(accountId);
      if (!await passwordVerifier(input.old_password, account.password_hash)) {
        throw authError(400, '3009', 'Old password incorrect');
      }
      const replacementHash = await bcrypt.hash(input.new_password, BCRYPT_COST);
      const updated = await repository.changePassword(account.account_id, account.password_hash, replacementHash);
      if (!updated) throw authError(409, '3009', 'Password changed concurrently; sign in again');
      return { reauthenticate: true };
    },
  };
}

module.exports = { createAuthService, verifyBcryptPassword, authError };
