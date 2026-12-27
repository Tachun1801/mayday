const { HttpError } = require('../shared/errors');

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const READ_POST_PATHS = new Set(['/patients/first-contact/lookup', '/ai/predict/image']);
const READ_POST_PATTERNS = [/^\/medical-records\/[1-9]\d*\/attachments\/[1-9]\d*\/ai-analyze$/];
// Session bookkeeping only (phiendangnhap/refreshtoken via DB functions); business data stays write-locked.
const SESSION_POST_PATHS = new Set(['/auth/login', '/auth/refresh-token', '/auth/logout']);

// HTTP boundary only: this does not grant PostgreSQL writes or isolate other apps.
function createWritePolicy({ enabled = false } = {}) {
  return (req, _res, next) => {
    const path = req.path.replace(/\/+$/, '').toLowerCase();
    if (enabled === true || READ_METHODS.has(req.method) ||
        (req.method === 'POST' && (READ_POST_PATHS.has(path) || SESSION_POST_PATHS.has(path) || READ_POST_PATTERNS.some((pattern) => pattern.test(path))))) return next();
    return next(new HttpError(403, '3101', 'Writes are disabled in this environment'));
  };
}

module.exports = { createWritePolicy };
