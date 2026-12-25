// HTTP layer for the slide-3 adapter: request in, service call, Sheet-shaped envelope out. Express 5 forwards rejected promises to the error handler.
const { identifier } = require('./administration-write.validation');

const ok = (res, data, extra = {}, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data, ...extra });

function createSheetAdminControllers({ reads, writes, staffWrites = writes, sessions }) {
  const detail = (auth, id) => reads.userDetail(auth.staff_id, id, { anyBranch: auth?.role_name === 'admin' });
  return {
    users: {
      async list(req, res) { const result = await reads.listUsers(req.auth, req.query); ok(res, result.items, { total: result.total }); },
      async get(req, res) { ok(res, await detail(req.auth, identifier(req.params.id))); },
      async create(req, res) { const created = await writes.createStaff(req.auth, req.body); ok(res, await detail(req.auth, created.account_id), {}, 201); },
      async createStaff(req, res) { const created = await staffWrites.createStaff(req.auth, req.body); ok(res, await detail(req.auth, created.account_id), {}, 201); },
      async update(req, res) { await writes.updateAccount(req.auth, req.params.id, req.body); ok(res, await detail(req.auth, identifier(req.params.id))); },
      async assign(req, res) { ok(res, await writes.assignStaff(req.auth, req.params.id, req.body)); },
      async remove(req, res) { ok(res, await writes.deleteAccount(req.auth, req.params.id)); },
    },
    sessions: {
      async list(req, res) { ok(res, await sessions.list(req.auth, req.params.id)); },
      async revokeAll(req, res) { ok(res, await sessions.revokeAll(req.auth, req.params.id)); },
      async revokeOne(req, res) { ok(res, await sessions.revokeOne(req.auth, req.params.id, req.params.session_id)); },
    },
    roles: {
      async list(_req, res) { ok(res, await reads.listRoles()); },
      async create(req, res) { const created = await writes.createRoleFromSheet(req.auth, req.body); ok(res, await reads.roleSummary(created.role_id), {}, 201); },
    },
    permissions: {
      async list(_req, res) { ok(res, await reads.listPermissions()); },
      async create(req, res) { ok(res, await writes.createPermission(req.auth, req.body), {}, 201); },
      async update(req, res) { ok(res, await writes.updatePermission(req.auth, req.params.id, req.body)); },
      async remove(req, res) { ok(res, await writes.deletePermission(req.auth, req.params.id)); },
    },
    rolePermissions: {
      async grant(req, res) { ok(res, await writes.grantPermissions(req.auth, req.body)); },
      async ofRole(req, res) { ok(res, await reads.rolePermissionsOf(req.params.role_id)); },
      async revoke(req, res) { ok(res, await writes.revokePermission(req.auth, req.params.role_id, req.params.permission_id)); },
    },
  };
}

module.exports = { createSheetAdminControllers };
