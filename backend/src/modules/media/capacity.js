// Process-local bound on buffered image work (not a persistent or distributed quota). One instance is shared by the legacy upload route
// and the slide-8 multipart route so the limit (4 in total, 1 per account) holds across both.
const { HttpError } = require('../../shared/errors');

const leaseKey = Symbol('mediaLease');

function createCapacity() {
  const active = new Map();
  let total = 0;
  let batches = 0;
  const readActive = new Map();
  let readTotal = 0;
  function guard({ batch = false } = {}) {
    return (req, res, next) => {
      const account = req.auth?.account_id;
      if (!account) return next(new HttpError(403, '3101', 'Permission denied'));
      if (total >= 4 || active.has(account) || (batch && batches >= 1)) {
        res.set('Retry-After', '2');
        return next(new HttpError(429, null, 'Another image operation is in progress; try again after readback'));
      }
      total++; active.set(account, true);
      if (batch) batches++;
      let released = false;
      const lease = {
        running: false,
        finished: false,
        release() {
          if (!released) {
            released = true;
            total--;
            if (batch) batches--;
            active.delete(account);
          }
        },
      };
      req[leaseKey] = lease;
      function finished() { lease.finished = true; if (!lease.running) lease.release(); }
      res.once('finish', finished); res.once('close', finished);
      return next();
    };
  }
  function readGuard() {
    return (req, res, next) => {
      const account = req.auth?.account_id;
      if (!account) return next(new HttpError(403, '3101', 'Permission denied'));
      const accountCount = readActive.get(account) || 0;
      if (readTotal >= 12 || accountCount >= 4) {
        res.set('Retry-After', '2');
        return next(new HttpError(429, null, 'Too many concurrent image downloads; try again shortly'));
      }
      readTotal++;
      readActive.set(account, accountCount + 1);
      let released = false;
      const lease = {
        running: false,
        finished: false,
        release() {
          if (!released) {
            released = true;
            readTotal--;
            const cur = readActive.get(account) || 1;
            if (cur <= 1) readActive.delete(account);
            else readActive.set(account, cur - 1);
          }
        },
      };
      req[leaseKey] = lease;
      function finished() { lease.finished = true; if (!lease.running) lease.release(); }
      res.once('finish', finished); res.once('close', finished);
      return next();
    };
  }
  // Keeps the lease until the handler's work (storage + DB) is done, even if the client has already gone away.
  async function hold(req, work) {
    const lease = req[leaseKey]; lease.running = true;
    try { return await work(); } finally { lease.running = false; if (lease.finished) lease.release(); }
  }
  return { middleware: guard(), batchMiddleware: guard({ batch: true }), readMiddleware: readGuard(), hold, leaseKey };
}

module.exports = { createCapacity };
