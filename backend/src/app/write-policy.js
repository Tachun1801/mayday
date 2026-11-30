const { HttpError } = require('../shared/errors');

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const READ_POST_PATHS = new Set(['/auth/login', '/patients/first-contact/lookup']);

// HTTP boundary only: this does not grant PostgreSQL writes or isolate other apps.
function createWritePolicy({ enabled = false } = {}) {
  return (req, _res, next) => {
    const path = req.path.replace(/\/$/, '');
    if (enabled === true || READ_METHODS.has(req.method) ||
        (req.method === 'POST' && READ_POST_PATHS.has(path))) return next();
    return next(new HttpError(403, '3101', 'Writes are disabled in this environment'));
  };
}

module.exports = { createWritePolicy };
