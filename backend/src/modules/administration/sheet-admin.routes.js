// Slide 3 (admin module) adapter: Sheet-shaped routes over the existing administration services.
// Covers staff of the caller's branch (including PUT /users/:id/assign department/room assignment) and patient accounts.
const { Router } = require('express');
const { HttpError } = require('../../shared/errors');
const { createSheetAdminReadService } = require('./sheet-admin.service');
const { createAdministrationWriteService } = require('./administration-write.service');
const { createSheetAdminControllers } = require('./sheet-admin.controller');
const { createSessionAdminService } = require('./sheet-sessions.service');

function createSheetAdminRouters({ pool, authenticate, authorize, actionPermissions, patientSignupRoleId }) {
  const reads = createSheetAdminReadService(pool);
  const writes = createAdministrationWriteService(pool, { ...(actionPermissions ? { actionPermissions } : {}), patientRoleId: patientSignupRoleId ?? null });
  const staffWrites = createAdministrationWriteService(pool, { ...(actionPermissions ? { actionPermissions } : {}), patientRoleId: patientSignupRoleId ?? null, allowPatientCreate: false });
  const controller = createSheetAdminControllers({ reads, writes, staffWrites, sessions: createSessionAdminService(pool) });
  const staffOnly = (req, _res, next) => (req.auth?.staff_id ? next() : next(new HttpError(403, '3101', 'Permission denied')));
  const make = () => { const router = Router(); router.use(authenticate, staffOnly); return router; };

  const users = make();
  users.get('/', authorize('accounts.read'), controller.users.list);
  users.get('/:id', authorize('accounts.read'), controller.users.get);
  // Extension beyond the Sheet: admin session control (see doc/slide-gaps.md).
  users.get('/:id/sessions', authorize('sessions.revoke'), controller.sessions.list);
  users.delete('/:id/sessions', authorize('sessions.revoke'), controller.sessions.revokeAll);
  users.delete('/:id/sessions/:session_id', authorize('sessions.revoke'), controller.sessions.revokeOne);
  users.post('/', authorize('accounts.write'), controller.users.create);
  users.put('/:id/assign', authorize('accounts.write'), controller.users.assign);
  users.put('/:id', authorize('accounts.write'), controller.users.update);
  users.delete('/:id', authorize('accounts.write'), controller.users.remove);

  const roles = make();
  roles.get('/', authorize('permissions.read'), controller.roles.list);
  roles.post('/', authorize('permissions.write'), controller.roles.create);

  const permissions = make();
  permissions.get('/', authorize('permissions.read'), controller.permissions.list);
  permissions.post('/', authorize('permissions.write'), controller.permissions.create);
  permissions.put('/:id', authorize('permissions.write'), controller.permissions.update);
  permissions.delete('/:id', authorize('permissions.write'), controller.permissions.remove);

  const rolePermissions = make();
  rolePermissions.post('/', authorize('permissions.write'), controller.rolePermissions.grant);
  rolePermissions.get('/role/:role_id', authorize('permissions.read'), controller.rolePermissions.ofRole);
  rolePermissions.delete('/:role_id/:permission_id', authorize('permissions.write'), controller.rolePermissions.revoke);

  const createStaff = make();
  createStaff.post('/', authorize('accounts.write'), controller.users.createStaff);

  return { users, createStaff, roles, permissions, rolePermissions };
}

module.exports = { createSheetAdminRouters };
