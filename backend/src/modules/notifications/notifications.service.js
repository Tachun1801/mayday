const { HttpError } = require('../../shared/errors');
const { createNotificationsRepository } = require('./notifications.repository');
const { notificationId, registerTokenInput, listInput, readAllInput } = require('./notifications.validation');

function maskPushToken(raw) {
  if (typeof raw !== 'string' || !raw.length) return '***';
  if (raw.length <= 12) {
    return `${raw.slice(0, 2)}***${raw.slice(-2)}`;
  }
  return `${raw.slice(0, 6)}...${raw.slice(-4)}`;
}

function createNotificationsService(pool) {
  const repository = createNotificationsRepository(pool);
  const requireDb = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); };

  async function assertOwnNotification(id, accountId) {
    const row = await repository.findActiveOwner(id);
    if (!row) throw new HttpError(404, '9102', 'Notification not found');
    const ownerId = typeof row === 'object' ? row.account_id : row;
    if (String(ownerId) !== String(accountId)) throw new HttpError(404, '9102', 'Notification not found');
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
        const times = await repository.deviceTimes(deviceId);
        const iso = (value) => (value instanceof Date ? value.toISOString() : value ?? null);
        return {
          // Sheet token01 fields next to the native ones; raw fcm_token is masked to token_preview (S3-#4).
          id: deviceId,
          user_id: String(auth.account_id),
          token_preview: maskPushToken(input.token),
          device_type: input.platform ? input.platform.toLowerCase() : null,
          created_at: iso(times.created_at),
          updated_at: iso(times.updated_at),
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
      if (!updated) {
        const current = await repository.findActiveOwner(id);
        if (current && String(current.account_id ?? current) === accountId && current.read_at != null) {
          return { id, is_read: true };
        }
        throw new HttpError(404, '9102', 'Notification not found');
      }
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

    async listDevices(auth) {
      requireDb();
      const rows = await repository.listActiveDevices(String(auth.account_id));
      return {
        items: rows.map((row) => ({
          device_id: String(row.device_id),
          app_code: row.app_code,
          provider: row.provider,
          platform: row.platform ?? null,
          session_id: row.session_id == null ? null : String(row.session_id),
          token_preview: maskPushToken(row.token),
          metadata: row.metadata ?? null,
        })),
      };
    },

    async deactivateDevice(auth, rawDeviceId) {
      requireDb();
      const deviceId = notificationId(rawDeviceId);
      const accountId = String(auth.account_id);
      const existing = await repository.findActiveDeviceOwner(deviceId);
      if (!existing || String(existing.account_id) !== accountId) {
        throw new HttpError(404, '9102', 'Push device not found');
      }
      const deactivated = await repository.deactivateDevice(deviceId, accountId);
      if (!deactivated) throw new HttpError(404, '9102', 'Push device not found');
      return {};
    },
  };
}

module.exports = { createNotificationsService, maskPushToken };
