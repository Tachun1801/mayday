const { Router } = require('express');
const jwt = require('jsonwebtoken');
const { isActionAllowed } = require('../../config/auth');
const { publicCode } = require('../../shared/response-codes');
const { createPrincipalLimiter } = require('../../shared/rate-limit');
const { createAuthRepository } = require('./auth.repository');
const { createAuthService, authError } = require('./auth.service');
const { createSignupService } = require('./signup.service');
const { createProfileService } = require('./profile.service');
const { createRecoveryService } = require('./recovery.service');
const { createOwnSessionsService } = require('./own-sessions.service');

const webSessionHeader = 'X-Mayday-Web-Session';
const webCredentialNames = { token: 'mayday_web_access', refresh_token: 'mayday_web_refresh' };
const webSessionRequested = (req) => req.get(webSessionHeader) === '1';

function isCrossOriginRequest(req) {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() !== host.toLowerCase();
  } catch {
    return false;
  }
}

function webCookieOptions(req, { nodeEnv = 'development', webSessionCookieSecure = 'auto' } = {}) {
  const secure = webSessionCookieSecure === 'true'
    || nodeEnv === 'production'
    || (webSessionCookieSecure !== 'false' && Boolean(req.secure));
  const crossOrigin = secure && isCrossOriginRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: crossOrigin ? 'none' : 'strict',
    path: '/api/v1/auth',
  };
}

function webCredentials(req) {
  const cookies = new Map();
  for (const part of (req.get('cookie') || '').split(';')) {
    const trimmed = part.trim();
    const idx = trimmed.indexOf('=');
    if (idx > 0) cookies.set(trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim());
  }
  return Object.fromEntries(Object.entries(webCredentialNames).map(([key, name]) => [key, cookies.get(name)]));
}

function writeWebCredentials(req, res, data, cookieConfig) {
  const options = webCookieOptions(req, cookieConfig);
  for (const [key, name] of Object.entries(webCredentialNames)) res.cookie(name, data[key], options);
}

function clearWebCredentials(req, res, cookieConfig) {
  const options = webCookieOptions(req, cookieConfig);
  for (const name of Object.values(webCredentialNames)) res.clearCookie(name, options);
}

function toWebSessionPayload(data, { includeRefreshToken = false } = {}) {
  const copy = { ...data, can_refresh: true };
  if (!includeRefreshToken) delete copy.refresh_token;
  return copy;
}

function cookieMatchesSession(req, jwtSecret, sessionId) {
  const { token } = webCredentials(req);
  if (!token) return false;
  const authMatch = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') || '');
  if (authMatch && authMatch[1] === token) return true;
  if (!sessionId) return false;
  try {
    const claims = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'], issuer: 'mayday', audience: 'mayday-clients', ignoreExpiration: true,
    });
    return claims.sid != null && String(claims.sid) === String(sessionId);
  } catch {
    return false;
  }
}

function createLoginLimiter({ now = Date.now, maxEntries = 1000, maxAttempts = 10, windowMs = 60000, message = 'Too many login attempts', countOnlyFailed = false } = {}) {
  const attempts = new Map();
  return (req, res, next) => {
    const timestamp = now();
    for (const [key, entry] of attempts) {
      if (timestamp >= entry.expiresAt) attempts.delete(key);
    }
    const key = req.ip || 'unknown';
    let entry = attempts.get(key);
    if (!countOnlyFailed && !entry && attempts.size >= maxEntries) {
      res.set('Retry-After', String(Math.max(1, Math.ceil(windowMs / 1000))));
      return res.status(429).json({ code: publicCode('3101'), message, data: null });
    }
    if (entry && entry.count >= maxAttempts) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.expiresAt - timestamp) / 1000))));
      return res.status(429).json({ code: publicCode('3101'), message, data: null });
    }
    if (!entry) {
      if (attempts.size >= maxEntries) {
        const oldestKey = attempts.keys().next().value;
        if (oldestKey !== undefined) attempts.delete(oldestKey);
      }
      entry = { count: 0, expiresAt: timestamp + windowMs };
      attempts.set(key, entry);
    }
    entry.count += 1;
    if (countOnlyFailed) {
      let refunded = false;
      const refund = () => {
        if (refunded) return;
        refunded = true;
        entry.count = Math.max(0, entry.count - 1);
      };
      res.on('finish', () => {
        if (res.statusCode < 400) refund();
      });
    }
    return next();
  };
}

function createAuthModule({ pool, jwtSecret, actionPermissions = {}, passwordVerifier, patientSignupRoleId, smsSender = null, otpGenerator, nodeEnv = 'development', webSessionCookieSecure = 'auto', refreshReuseGraceSeconds = 0 }) {
  const cookieConfig = { nodeEnv, webSessionCookieSecure };
  const repository = createAuthRepository(pool);
  const service = createAuthService({ repository, jwtSecret, passwordVerifier, actionPermissions, refreshReuseGraceSeconds });
  const recovery = createRecoveryService({ pool, smsSender, otpGenerator });
  const ownSessions = createOwnSessionsService(pool);
  const router = Router();
  if (patientSignupRoleId) {
    const signup = createSignupService(pool, patientSignupRoleId);
    router.post('/signup', createLoginLimiter({ maxAttempts: 5, message: 'Too many registration attempts' }), async (req, res) => {
      const data = await signup(req.body);
      res.status(201).json({ code: '1000', message: 'OK', data });
    });
  }

  async function authenticate(req, _res, next) {
    try {
      const authorization = req.get('authorization');
      if (!authorization) throw authError(401, '3003', 'User not authenticated');
      const match = /^Bearer ([^\s]+)$/i.exec(authorization);
      if (!match) throw authError(401, '3001', 'Token is invalid');
      const result = await service.authenticate(match[1]);
      req.auth = result.principal;
      req.sessionId = result.sessionId;
      next();
    } catch (error) {
      next(error);
    }
  }

  async function authenticateForLogout(req, res, next) {
    try {
      const authorization = req.get('authorization');
      let token;
      if (authorization) {
        const match = /^Bearer ([^\s]+)$/i.exec(authorization);
        if (!match) throw authError(401, '3001', 'Token is invalid');
        token = match[1];
      } else {
        token = webSessionRequested(req) ? webCredentials(req).token : null;
        if (!token) throw authError(401, '3003', 'User not authenticated');
      }
      // Allow an expired (still validly signed, active-session) access JWT to revoke its session on logout.
      const result = await service.authenticate(token, { ignoreExpiration: true });
      req.auth = result.principal;
      req.sessionId = result.sessionId;
      next();
    } catch (error) {
      if (error?.status === 401 && webSessionRequested(req)) {
        const creds = webCredentials(req);
        if (creds.token || creds.refresh_token) {
          clearWebCredentials(req, res, cookieConfig);
        }
      }
      next(error);
    }
  }

  function authorize(action) {
    return (req, _res, next) => {
      if (!req.auth) return next(authError(401, '3003', 'User not authenticated'));
      const mapping = Object.hasOwn(actionPermissions, action) ? actionPermissions[action] : null;
      if (!isActionAllowed(req.auth.permissions, mapping)) {
        return next(authError(403, '3101', 'Permission denied'));
      }
      return next();
    };
  }

  router.post('/login', createLoginLimiter({ countOnlyFailed: true }), async (req, res, next) => {
    try {
      const webSession = webSessionRequested(req) && (req.body?.platform ?? 'WEB') === 'WEB';
      const data = await service.login(req.body, { ip: req.ip, webSession });
      res.set('Cache-Control', 'no-store');
      const includeRefreshToken = webSession && webCookieOptions(req, cookieConfig).sameSite === 'none';
      if (webSession) writeWebCredentials(req, res, data, cookieConfig);
      res.json({ code: '1000', message: 'OK', data: webSession ? toWebSessionPayload(data, { includeRefreshToken }) : data });
    } catch (error) {
      next(error);
    }
  });
  // Sheet `POST /api/auth/refresh-token`: no Authorization header; rotates the refresh token.
  router.post('/refresh-token', createLoginLimiter({ maxAttempts: 60, windowMs: 60000, message: 'Too many refresh attempts' }), async (req, res, next) => {
    try {
      const webSession = webSessionRequested(req);
      const isPlainObject = req.body && typeof req.body === 'object' && !Array.isArray(req.body);
      const body = webSession && (req.body == null || (isPlainObject && !req.body.refresh_token))
        ? { ...(isPlainObject ? req.body : {}), refresh_token: webCredentials(req).refresh_token }
        : req.body;
      const data = await service.refreshToken(body, { ip: req.ip, webSession });
      res.set('Cache-Control', 'no-store');
      const includeRefreshToken = webSession && webCookieOptions(req, cookieConfig).sameSite === 'none';
      if (webSession) writeWebCredentials(req, res, data, cookieConfig);
      res.json({ code: '1000', message: 'OK', data: webSession ? toWebSessionPayload(data, { includeRefreshToken }) : data });
    } catch (error) {
      if (error?.status === 401 && webSessionRequested(req)) {
        const creds = webCredentials(req);
        if (creds.token || creds.refresh_token) clearWebCredentials(req, res, cookieConfig);
      }
      next(error);
    }
  });
  router.get('/web-session', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { token, refresh_token } = webCredentials(req);
      if (!webSessionRequested(req) || !refresh_token) throw authError(401, '3003', 'User not authenticated');
      if (!token) {
        res.set('X-Mayday-Web-Refreshable', '1');
        throw authError(401, '3002', 'Token expired');
      }
      const { principal, expiresAt, sessionId } = await service.authenticate(token);
      const expires_in = expiresAt - Math.floor(Date.now() / 1000);
      if (expires_in <= 0) {
        res.set('X-Mayday-Web-Refreshable', '1');
        throw authError(401, '3002', 'Token expired');
      }
      res.json({ code: '1000', message: 'OK', data: { token, expires_in, user_info: principal, web_session_id: sessionId, can_refresh: true } });
    } catch (error) {
      const creds = webCredentials(req);
      if (error?.status === 401 && error?.code === '3002' && webSessionRequested(req) && creds.refresh_token) {
        res.set('X-Mayday-Web-Refreshable', '1');
      } else if (error?.status === 401 && webSessionRequested(req) && (creds.token || creds.refresh_token)) {
        clearWebCredentials(req, res, cookieConfig);
      }
      next(error);
    }
  });
  // Sheet `1.3 logout`: revokes the session of the presented token (including expired JWT of an active session).
  router.post('/logout', authenticateForLogout, async (req, res, next) => {
    try {
      const data = await service.logout(req.auth, req.sessionId);
      if (webSessionRequested(req) && cookieMatchesSession(req, jwtSecret, req.sessionId)) {
        clearWebCredentials(req, res, cookieConfig);
      }
      res.json({ code: '1000', message: 'Đăng xuất thành công', data });
    } catch (error) {
      next(error);
    }
  });
  router.get('/me', authenticate, (req, res) => {
    res.json({ code: '1000', message: 'OK', data: { user_info: req.auth } });
  });
  router.get('/sessions', authenticate, async (req, res, next) => {
    try {
      res.json({ code: '1000', message: 'OK', data: await ownSessions.listOwnSessions(req.auth, req.sessionId) });
    } catch (error) {
      next(error);
    }
  });
  router.delete('/sessions/:sessionId', authenticate, async (req, res, next) => {
    try {
      const data = await ownSessions.revokeOwnSession(req.auth, req.sessionId, req.params.sessionId);
      if (webSessionRequested(req) && cookieMatchesSession(req, jwtSecret, req.params.sessionId)) {
        clearWebCredentials(req, res, cookieConfig);
      }
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });
  router.put('/me', authenticate, async (req, res, next) => {
    try {
      const data = await service.updateOwnProfile(req.auth.account_id, req.body);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });
  const changePasswordLimit = createPrincipalLimiter({ max: 10, windowMs: 60000, evictOldest: true, message: 'Too many password change attempts' });
  const handleChangePassword = async (req, res, next) => {
    try {
      const data = await service.changePassword(req.auth.account_id, req.body);
      if (webSessionRequested(req)) clearWebCredentials(req, res, cookieConfig);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  };
  router.post('/change-password', authenticate, changePasswordLimit, handleChangePassword);
  router.put('/change-password', authenticate, changePasswordLimit, handleChangePassword);

  // Slide 2 password recovery (makhoiphuc + Telegram Bot OTP).
  router.post('/forgot-password', createLoginLimiter({ maxAttempts: 5, message: 'Too many recovery attempts' }), async (req, res, next) => {
    try {
      res.json({ code: '1000', message: 'OK', data: await recovery.forgotPassword(req.body, { ip: req.ip }) });
    } catch (error) {
      next(error);
    }
  });
  router.post('/verify-otp', createLoginLimiter({ maxAttempts: 10, message: 'Too many verification attempts' }), async (req, res, next) => {
    try {
      res.json({ code: '1000', message: 'OK', data: await recovery.verifyOtp(req.body) });
    } catch (error) {
      next(error);
    }
  });
  router.post('/reset-password', createLoginLimiter({ maxAttempts: 10, message: 'Too many reset attempts' }), async (req, res, next) => {
    try {
      res.json({ code: '1000', message: 'OK', data: await recovery.resetPassword(req.body) });
    } catch (error) {
      next(error);
    }
  });

  // Sheet `GET/PUT /api/profile`: mounted separately at /api/v1/profile (see app.js).
  const profile = createProfileService(pool);
  const profileRouter = Router();
  profileRouter.get('/', authenticate, async (req, res, next) => {
    try { res.json({ code: '1000', message: 'OK', data: await profile.read(req.auth) }); } catch (error) { next(error); }
  });
  profileRouter.put('/', authenticate, async (req, res, next) => {
    try { res.json({ code: '1000', message: 'OK', data: await profile.update(req.auth, req.body) }); } catch (error) { next(error); }
  });

  return { router, profileRouter, authenticate, authorize, loadPrincipal: service.loadPrincipal, service };
}

module.exports = { createAuthModule, createLoginLimiter };
