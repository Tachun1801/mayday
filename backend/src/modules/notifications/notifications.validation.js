const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');

const PROVIDERS = new Set(['FCM', 'APNS', 'WEB_PUSH']);
const PLATFORMS = new Set(['ANDROID', 'IOS', 'WEB']);
const CODE_RE = /^[A-Z0-9_]+$/;
const invalid = (message = 'Invalid parameter value', code = '2003') => new HttpError(400, code, message);

function plainObject(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Request body invalid', '2007');
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw invalid();
}

function notificationId(raw) {
  const value = String(raw ?? '');
  if (!isBigintId(value)) throw invalid('Invalid notification ID', '2003');
  return value;
}

function registerTokenInput(body) {
  plainObject(body, ['fcm_token', 'token', 'provider', 'platform', 'device_type', 'app_code', 'metadata']);
  const rawToken = body.token ?? body.fcm_token;
  if (rawToken === undefined || rawToken === null) throw invalid('Missing device token', '9101');
  if (typeof rawToken !== 'string' || rawToken.includes('\0')) throw invalid('Invalid device token', '2002');
  const token = rawToken.trim();
  if (!token) throw invalid('Missing device token', '9101');
  if (token.length > 1024) throw invalid('Device token too long', '2003');

  let provider = 'FCM';
  if (body.provider !== undefined && body.provider !== null) {
    if (typeof body.provider !== 'string') throw invalid('Invalid push provider', '2002');
    provider = body.provider.trim().toUpperCase();
  }
  if (!PROVIDERS.has(provider)) throw invalid('Invalid push provider', '2003');

  let platform = null;
  // Sheet token01 sends `device_type` (android|ios|web); it is an alias of `platform`.
  const rawPlatform = body.platform !== undefined && body.platform !== null ? body.platform : body.device_type;
  if (rawPlatform !== undefined && rawPlatform !== null) {
    if (typeof rawPlatform !== 'string') throw invalid('Invalid platform', '2002');
    platform = rawPlatform.trim().toUpperCase();
    if (!PLATFORMS.has(platform)) throw invalid('Invalid platform', '2003');
  }

  let appCode = 'DRMAYDAY_WEB';
  if (body.app_code !== undefined && body.app_code !== null) {
    if (typeof body.app_code !== 'string') throw invalid('Invalid app_code', '2002');
    appCode = body.app_code.trim().toUpperCase();
    if (!appCode || appCode.length > 50 || !CODE_RE.test(appCode)) throw invalid('Invalid app_code', '2003');
  }

  let metadata = null;
  if (body.metadata !== undefined && body.metadata !== null) {
    if (typeof body.metadata !== 'object' || Array.isArray(body.metadata)) throw invalid('Invalid metadata', '2002');
    if (JSON.stringify(body.metadata).includes('\\u0000')) throw invalid('Invalid metadata', '2003');
    metadata = body.metadata;
  }

  return { token, provider, platform, appCode, metadata };
}

function listInput(query = {}) {
  const pageRaw = query.page === undefined ? '1' : String(query.page);
  const limitRaw = query.limit === undefined ? '20' : String(query.limit);
  if (!/^\d+$/.test(pageRaw) || !/^\d+$/.test(limitRaw)) throw invalid('Invalid pagination', '2003');
  const page = Number(pageRaw);
  const limit = Number(limitRaw);
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit)
      || page < 1 || page > 1000000 || limit < 1 || limit > 100
      || !Number.isSafeInteger((page - 1) * limit)) {
    throw invalid('Invalid pagination', '2003');
  }

  let unreadOnly = false;
  if (query.unread_only !== undefined) {
    if (!['true', 'false'].includes(String(query.unread_only))) throw invalid('Invalid unread_only flag', '2003');
    unreadOnly = String(query.unread_only) === 'true';
  }

  let type = null;
  if (query.type !== undefined && query.type !== '') {
    if (typeof query.type !== 'string' || query.type.length > 30 || !CODE_RE.test(query.type)) throw invalid('Invalid notification type', '2003');
    type = query.type;
  }

  return { page, limit, offset: (page - 1) * limit, unreadOnly, type };
}

function readAllInput(body) {
  if (body === undefined || body === null) return { appCode: null };
  plainObject(body, ['app_code']);
  if (body.app_code === undefined || body.app_code === null) return { appCode: null };
  if (typeof body.app_code !== 'string' || !body.app_code.trim() || body.app_code.length > 50 || !CODE_RE.test(body.app_code.trim().toUpperCase())) {
    throw invalid('Invalid app_code', '2003');
  }
  return { appCode: body.app_code.trim().toUpperCase() };
}

module.exports = { notificationId, registerTokenInput, listInput, readAllInput };
