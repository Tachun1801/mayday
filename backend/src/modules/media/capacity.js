// Process-local bound on buffered image work (not a persistent or distributed quota). One instance is shared by the legacy upload route
// and the slide-8 multipart route so the limit (4 in total, 1 per account) holds across both.
const { HttpError } = require('../../shared/errors');

const leaseKey = Symbol('mediaLease');

function createCapacity() {
  const active = new Map();
  let total = 0;
  function middleware(req, res, next) {
    const account = req.auth?.account_id;
    if (!account) return next(new HttpError(403, '3101', 'Permission denied'));
    if (total >= 4 || active.has(account)) {
      res.set('Retry-After', '2');
      return next(new HttpError(429, null, 'Another image operation is in progress; try again after readback'));
    }
    total++; active.set(account, true);
    let released = false;
    const lease = { running: false, finished: false, release() { if (!released) { released = true; total--; active.delete(account); } } };
    req[leaseKey] = lease;
    function finished() { lease.finished = true; if (!lease.running) lease.release(); }
    res.once('finish', finished); res.once('close', finished);
    return next();
  }
  // Keeps the lease until the handler's work (storage + DB) is done, even if the client has already gone away.
  async function hold(req, work) {
    const lease = req[leaseKey]; lease.running = true;
    try { return await work(); } finally { lease.running = false; if (lease.finished) lease.release(); }
  }
  return { middleware, hold, leaseKey };
}

module.exports = { createCapacity };
