// Admin session control (extension beyond the Sheet, which only has self-service logout).
// SQL lives in sheet-sessions.repository.js; the DB functions re-check the THU_HOI_PHIEN_DANG_NHAP permission.
// Visibility follows the slide-3 user routes: only accounts the staff member can already see (own branch staff, patients).
const { HttpError } = require('../../shared/errors');
const { createAdministrationRepository } = require('./administration.repository');
const { createSessionAdminRepository } = require('./sheet-sessions.repository');
const { identifier } = require('./administration-write.validation');

const REASON = 'QUAN_TRI';
const forbidden = () => new HttpError(403, '3101', 'Permission denied');

function createSessionAdminService(pool) {
  const accounts = createAdministrationRepository(pool);
  const sessions = createSessionAdminRepository(pool);

  async function visibleAccount(auth, rawId) {
    const id = identifier(rawId);
    const anyBranch = auth?.role_name === 'admin';
    const target = await accounts.user(auth.staff_id, id, { anyBranch });
    if (!target) throw new HttpError(404, '3007', 'User account not found');
    if (!target.is_patient && String(target.user_id) !== String(auth.account_id)) {
      if (!auth?.role_id || !target.role_id) throw forbidden();
      const [callerPerms, targetPerms] = await Promise.all([
        accounts.rolePermissions(auth.role_id),
        accounts.rolePermissions(target.role_id),
      ]);
      const held = new Set((callerPerms?.items || []).map((p) => p.ten_quyen_han));
      if (!(targetPerms?.items || []).every((p) => held.has(p.ten_quyen_han))) throw forbidden();
    }
    return id;
  }
  const guard = async (work) => {
    try { return await work(); } catch (error) {
      if (error?.code === 'P0001') throw forbidden(); // DB: caller lacks THU_HOI_PHIEN_DANG_NHAP
      throw error;
    }
  };

  return {
    async list(auth, rawId) {
      return sessions.listActive(await visibleAccount(auth, rawId));
    },
    async revokeAll(auth, rawId) {
      const id = await visibleAccount(auth, rawId);
      return guard(async () => ({ revoked: await sessions.revokeAll(id, REASON, auth.person_id) }));
    },
    async revokeOne(auth, rawId, rawSessionId) {
      const id = await visibleAccount(auth, rawId);
      const sessionId = identifier(rawSessionId);
      return guard(async () => {
        if (!await sessions.revokeOne(sessionId, id, REASON, auth.person_id)) throw new HttpError(404, null, 'Session not found or already revoked');
        return { revoked: 1 };
      });
    },
  };
}

module.exports = { createSessionAdminService };
