const { HttpError } = require('./errors');
function createPrincipalLimiter({ max = 10, windowMs = 60000, maxEntries = 1000, evictOldest = false, now = Date.now, message = 'Too many first-contact attempts' } = {}) {
  const attempts = new Map();
  return (req, res, next) => {
    const key = req.auth?.account_id;
    if (!key) return next(new HttpError(403, '3101', 'Permission denied'));
    const timestamp = now();
    for (const [id, value] of attempts) if (value.expires <= timestamp) attempts.delete(id);
    let entry = attempts.get(key);
    if (!entry && attempts.size >= maxEntries) {
      if (evictOldest) {
        const oldestKey = attempts.keys().next().value;
        if (oldestKey !== undefined) attempts.delete(oldestKey);
      } else {
        res.set('Retry-After', String(Math.max(1, Math.ceil(windowMs / 1000))));
        return next(new HttpError(429, null, message));
      }
    }
    if (!entry) {
      entry = { count: 0, expires: timestamp + windowMs };
      attempts.set(key, entry);
    }
    if (entry.count >= max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil(((entry?.expires || timestamp + windowMs) - timestamp) / 1000))));
      return next(new HttpError(429, null, message));
    }
    entry.count++; next();
  };
}
module.exports = { createPrincipalLimiter };
