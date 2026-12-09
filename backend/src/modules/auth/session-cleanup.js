// Periodic purge of dead refresh tokens (fn_don_dep_refresh_token): tokens of sessions revoked or expired
// more than `retainDays` ago. Opt-in (interval 0 = off); safe to run from several instances, the function is idempotent.
function createSessionCleanup({ pool, intervalMinutes, retainDays, logger = console, setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
  let running = false;
  async function runOnce() {
    if (running) return null;
    running = true;
    try {
      const { rows } = await pool.query('SELECT public.fn_don_dep_refresh_token(make_interval(days => $1::int)) AS removed', [retainDays]);
      const removed = rows[0].removed;
      if (removed > 0) logger.info(`Session cleanup removed ${removed} refresh token(s)`);
      return removed;
    } catch {
      logger.error('Session cleanup failed'); // no details: the error may carry connection data
      return null;
    } finally {
      running = false;
    }
  }
  function start() {
    if (!pool || !(intervalMinutes > 0)) return () => {};
    const timer = setIntervalFn(runOnce, intervalMinutes * 60000);
    timer.unref?.();
    return () => clearIntervalFn(timer);
  }
  return { runOnce, start };
}

module.exports = { createSessionCleanup };
