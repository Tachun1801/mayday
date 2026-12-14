const { HttpError } = require('../../shared/errors');
const { createNotificationsRepository } = require('./notifications.repository');
const { notificationId, registerTokenInput, listInput, readAllInput } = require('./notifications.validation');

function createNotificationsService(pool) {
  const repository = createNotificationsRepository(pool);
  const requireDb = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); };

  async function assertOwnNotification(id, accountId) {
    const row = await repository.findActiveOwner(id);
    if (!row) throw new HttpError(404, '9102', 'Notification not found');
    const ownerId = typeof row === 'object' ? row.account_id : row;
    if (String(ownerId) !== String(accountId)) throw new HttpError(403, '3106', "Cannot access another user's notification");
    return typeof row === 'object' ? row : { account_id: ownerId, read_at: null };
  }

  return {
    async registerToken(auth, sessionId, body) {
      requireDb();
      const input = registerTokenInput(body);
      try {
        const deviceId = await repository.registerDevice({
          accountId: String(auth.account_id),
          sessionId: sessionId ? String(sessionId) : null,
          ...input,
        });
        return {
          device_id: deviceId,
          account_id: String(auth.account_id),
          app_code: input.appCode,
          provider: input.provider,
          platform: input.platform,
          registered: true,
        };
      } catch (error) {
        if (['23503', '23514', '23502', '22001', '22P05', 'P0001'].includes(error.code)) {
          throw new HttpError(400, '2003', 'Invalid device registration parameter');
        }
        throw error;
      }
    },

    async list(auth, query) {
      requireDb();
      const paging = listInput(query);
      const data = await repository.listForAccount(String(auth.account_id), paging);
      return { ...data, page: paging.page, limit: paging.limit };
    },

    async markRead(auth, rawId) {
      requireDb();
      const id = notificationId(rawId);
      const accountId = String(auth.account_id);
      const existing = await assertOwnNotification(id, accountId);
      if (existing.read_at !== null && existing.read_at !== undefined) {
        return { id, is_read: true };
      }
      const updated = await repository.markRead(id, accountId);
      if (!updated) throw new HttpError(404, '9102', 'Notification not found');
      return { id, is_read: true };
    },

    async markAllRead(auth, body) {
      requireDb();
      const { appCode } = readAllInput(body);
      const markedCount = await repository.markAllRead(String(auth.account_id), appCode);
      return { marked_count: markedCount };
    },

    async remove(auth, rawId) {
      requireDb();
      const id = notificationId(rawId);
      const accountId = String(auth.account_id);
      await assertOwnNotification(id, accountId);
      const deleted = await repository.softDelete(id, accountId);
      if (!deleted) throw new HttpError(404, '9102', 'Notification not found');
      return {};
    },
  };
}

module.exports = { createNotificationsService };
