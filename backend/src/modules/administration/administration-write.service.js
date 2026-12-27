const bcrypt = require('bcryptjs');
const { HttpError } = require('../../shared/errors');
const { BCRYPT_COST } = require('../../shared/password-policy');
const { withTransaction } = require('../../database/transaction');
const validate = require('./administration-write.validation');
const { createAdministrationWriteRepository } = require('./administration-write.repository');
const denied = () => new HttpError(403, '3101', 'Permission denied');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../config/auth');
// Not found for ids in the path/body of the Sheet admin APIs: code null lets http.js map 404 to merged code 9992.
const missing = (message) => new HttpError(404, null, message);
const CORE_PROTECTED_ROLES = new Set(['admin', 'bac_si', 'dieu_duong', 'benh_nhan']);
function createAdministrationWriteService(pool, { hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST), actionPermissions = DEFAULT_ACTION_PERMISSIONS, patientRoleId = null, allowPatientCreate = true } = {}) {
  // Permission names that RBAC resolves actions by. Renaming/deleting them would lock admins out; renaming to them would escalate.
  const protectedNames = new Set(Object.values(actionPermissions).flat());
  async function run(principal, operation, { referenced = false } = {}) {
    if (!principal?.staff_id || !principal?.account_id || !Array.isArray(principal.permissions)) throw denied();
    const accountId = validate.identifier(String(principal.account_id));
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
    try {
      return await withTransaction(pool, async (client) => {
        const repository = createAdministrationWriteRepository(client);
        const actor = await repository.actor(accountId);
        if (!actor || actor.person_id !== String(principal.staff_id) || actor.role_id !== String(principal.role_id)) throw denied();
        if (!await repository.role(actor.role_id)) throw denied();
        const permissions = await repository.permissions(actor.role_id);
        const names = new Set(permissions.map((permission) => permission.name));
        if (!principal.permissions.every((permission) => names.has(permission))) throw denied();
        return operation(repository, actor, names);
      });
    } catch (error) {
      if (referenced && ['23503', '23001'].includes(error.code)) throw new HttpError(409, '2003', 'Resource is still referenced by other data');
      if (error.code === '23505') throw new HttpError(409, '3006', 'Resource already exists');
      if (['40P01', '40001'].includes(error.code)) throw new HttpError(409, '2003', 'Administration data changed or conflicts');
      if (['23503', '23514', '23502', '22001'].includes(error.code)) throw validate.invalid();
      throw error;
    }
  }
  async function grantable(repository, roleId, names) {
    if (!await repository.role(roleId)) throw validate.invalid();
    const permissions = await repository.permissions(roleId);
    if (!permissions.every((permission) => names.has(permission.name))) throw denied();
  }
  async function assertRoleScope(repository, roleId, actor) {
    if (actor.role_name === 'admin') return;
    if (await repository.roleHasOtherScope(roleId, actor.branch_id)) throw denied();
  }
  return {
    async createStaff(principal, body) {
      const input = validate.staffInput(body);
      // Hash only validated input. No passwords/hashes are returned or logged.
      if (!principal?.staff_id) throw denied();
      const hash = await hashPassword(input.password);
      // Patient role accounts get nguoi + benhnhan + taikhoan (same rows as public signup); everything else is staff.
      const configuredPatient = patientRoleId !== null && input.role_id === String(patientRoleId);
      if (configuredPatient && !allowPatientCreate) throw new HttpError(400, '2003', 'Cannot create a patient account on a staff endpoint');
      return run(principal, async (repository, actor, names) => {
        if (input.branch_id && String(input.branch_id) !== String(actor.branch_id)) throw denied();
        const targetRole = await repository.role(input.role_id);
        if (!targetRole) throw validate.invalid();
        const patient = configuredPatient || targetRole.name === 'benh_nhan';
        if (patient && !allowPatientCreate) throw new HttpError(400, '2003', 'Cannot create a patient account on a staff endpoint');
        if (patient) {
          if (input.department_id != null || input.room_id != null) throw validate.invalid();
          return repository.createPatient(input, hash);
        }
        await grantable(repository, input.role_id, names);
        const created = await repository.createStaff(input, actor, hash, actor.branch_id);
        if (!created) throw validate.invalid();
        return created;
      }).catch((error) => {
        if (error?.status === 409 && ['2003', '3006'].includes(error.code)) throw new HttpError(409, '3006', 'User phone or email already exists');
        throw error;
      });
    },
    async assignStaff(principal, id, body) {
      const targetId = validate.identifier(id), input = validate.assignInput(body);
      return run(principal, async (repository, actor, names) => {
        if (input.branch_id && String(input.branch_id) !== String(actor.branch_id)) throw denied();
        const target = await repository.account(targetId, actor.branch_id);
        if (!target) throw new HttpError(404, '3007', 'User account not found');
        if (target.is_patient) throw new HttpError(400, '2003', 'Patient account cannot be assigned to a department or room');
        await grantable(repository, target.role_id, names);
        const placement = await repository.resolvePlacement(actor.branch_id, input.department_id, input.room_id);
        if (!placement) throw validate.invalid();
        await repository.assignStaff(target.person_id, actor.branch_id, placement.department_id, placement.room_id);
        return {
          user_id: target.account_id,
          branch_id: actor.branch_id,
          department_id: placement.department_id,
          room_id: placement.room_id,
        };
      });
    },
    async updateAccount(principal, id, body) {
      const targetId = validate.identifier(id), input = validate.accountPatch(body);
      return run(principal, async (repository, actor, names) => {
        if (targetId === actor.account_id && (Object.hasOwn(input, 'role_id') || Object.hasOwn(input, 'is_active'))) throw denied();
        const target = await repository.account(targetId, actor.branch_id);
        if (!target) throw new HttpError(404, '3007', 'User account not found');
        if (target.is_patient) {
          // Patients keep the patient role: giving one a staff role would create an account without a staff row.
          if (input.role_id) throw new HttpError(400, '2003', 'Role of a patient account cannot be changed');
        } else {
          if (input.role_id) {
            const targetRole = await repository.role(input.role_id);
            if (!targetRole) throw validate.invalid();
            if ((patientRoleId !== null && String(input.role_id) === String(patientRoleId)) || targetRole.name === 'benh_nhan') {
              throw new HttpError(400, '2003', 'Staff account cannot be assigned the patient role');
            }
          }
          await grantable(repository, target.role_id, names);
          if (input.role_id) await grantable(repository, input.role_id, names);
        }
        return repository.updateAccount(target, input);
      });
    },
    async createRole(principal, body) {
      validate.object(body, ['ten_vai_tro', 'ten_hien_thi', 'mo_ta_vai_tro']);
      const input = { ten_vai_tro: validate.text(body.ten_vai_tro, 50, true), ten_hien_thi: validate.text(body.ten_hien_thi, 100, true), mo_ta_vai_tro: validate.text(body.mo_ta_vai_tro, 8000) };
      return run(principal, (repository) => repository.createRole(input));
    },
    // Sheet `POST /api/roles`: name doubles as display name; parent_role_id has no column.
    async createRoleFromSheet(principal, body) {
      const input = validate.roleInput(body);
      return run(principal, (repository) => repository.createRole(input));
    },
    async deleteRole(principal, id) {
      const roleId = validate.identifier(id);
      return run(principal, async (repository, actor, names) => {
        if (roleId === actor.role_id) throw denied();
        if (patientRoleId !== null && roleId === String(patientRoleId)) throw denied();
        const target = await repository.role(roleId, true);
        if (!target) throw missing('Role not found');
        if (CORE_PROTECTED_ROLES.has(String(target.name || '').trim().toLowerCase())) throw denied();
        await assertRoleScope(repository, roleId, actor);
        const previous = await repository.permissions(roleId);
        if (!previous.every((permission) => names.has(permission.name))) throw denied();
        if (await repository.roleHasAccounts(roleId)) {
          throw new HttpError(409, '2003', 'Role is still assigned to existing accounts');
        }
        await repository.deleteRole(roleId);
        return { role_id: roleId, deleted: true };
      }, { referenced: true });
    },
    async deleteAccount(principal, id) {
      const targetId = validate.identifier(id);
      return run(principal, async (repository, actor, names) => {
        if (targetId === actor.account_id) throw denied();
        const target = await repository.account(targetId, actor.branch_id);
        if (!target) throw new HttpError(404, '3007', 'User account not found');
        if (!target.is_patient) await grantable(repository, target.role_id, names);
        await repository.deleteAccount(target);
        return {};
      }, { referenced: true });
    },
    async createPermission(principal, body) {
      const input = validate.permissionInput(body);
      return run(principal, (repository) => repository.createPermission(input));
    },
    async updatePermission(principal, id, body) {
      const permissionId = validate.identifier(id), input = validate.permissionInput(body, true);
      return run(principal, async (repository, actor, names) => {
        const current = await repository.permission(permissionId);
        if (!current) throw missing('Permission not found');
        const assignedRoles = await repository.permissionAssignedRoles(permissionId);
        if (assignedRoles.length > 0) {
          if (!names.has(current.name)) throw denied();
          for (const roleId of assignedRoles) {
            if (roleId === actor.role_id) throw denied();
            await assertRoleScope(repository, roleId, actor);
            if (!(await repository.permissions(roleId)).every((p) => names.has(p.name))) throw denied();
          }
        }
        if (input.name !== undefined && input.name !== current.name && (protectedNames.has(current.name) || protectedNames.has(input.name))) throw denied();
        if (!Object.keys(input).length) throw validate.invalid();
        return repository.updatePermission(permissionId, input);
      });
    },
    async deletePermission(principal, id) {
      const permissionId = validate.identifier(id);
      return run(principal, async (repository, actor, names) => {
        const current = await repository.permission(permissionId);
        if (!current) throw missing('Permission not found');
        const assignedRoles = await repository.permissionAssignedRoles(permissionId);
        if (assignedRoles.length > 0) {
          if (!names.has(current.name)) throw denied();
          for (const roleId of assignedRoles) {
            if (roleId === actor.role_id) throw denied();
            await assertRoleScope(repository, roleId, actor);
            if (!(await repository.permissions(roleId)).every((p) => names.has(p.name))) throw denied();
          }
        }
        if (protectedNames.has(current.name)) throw denied();
        await repository.deletePermission(permissionId);
        return {};
      });
    },
    // Additive grant (Sheet `POST /api/role_permissions`): same subset-privilege guards as replacePermissions, duplicates are ignored.
    async grantPermissions(principal, body) {
      const input = validate.grantInput(body);
      return run(principal, async (repository, actor, names) => {
        if (input.role_id === actor.role_id) throw denied();
        if (!await repository.role(input.role_id, true)) throw missing('Role not found');
        await assertRoleScope(repository, input.role_id, actor);
        const previous = await repository.permissions(input.role_id);
        if (!previous.every((permission) => names.has(permission.name))) throw denied();
        const requested = await repository.permissionIds(input.permission_ids);
        if (requested.length !== input.permission_ids.length) throw missing('Permission not found');
        if (!requested.every((permission) => names.has(permission.name))) throw denied();
        await repository.grantPermissions(input.role_id, input.permission_ids, actor.person_id);
        return {};
      });
    },
    async revokePermission(principal, roleIdText, permissionIdText) {
      const roleId = validate.identifier(roleIdText), permissionId = validate.identifier(permissionIdText);
      return run(principal, async (repository, actor, names) => {
        if (roleId === actor.role_id) throw denied();
        if (!await repository.role(roleId, true)) throw missing('Role not found');
        await assertRoleScope(repository, roleId, actor);
        const previous = await repository.permissions(roleId);
        if (!previous.every((permission) => names.has(permission.name))) throw denied();
        const [permission] = await repository.permissionIds([permissionId]);
        if (!permission) throw missing('Permission not found');
        if (!names.has(permission.name)) throw denied();
        if (!await repository.revokePermission(roleId, permissionId)) throw missing('Role permission not found');
        return {};
      });
    },
    async replacePermissions(principal, id, body) {
      const roleId = validate.identifier(id);
      validate.object(body, ['permission_ids']);
      if (!Array.isArray(body.permission_ids) || body.permission_ids.length > 1000) throw validate.invalid();
      const ids = body.permission_ids.map(validate.identifier);
      if (new Set(ids).size !== ids.length) throw validate.invalid();
      return run(principal, async (repository, actor, names) => {
        if (roleId === actor.role_id) throw denied();
        if (!await repository.role(roleId, true)) throw missing('Role not found');
        await assertRoleScope(repository, roleId, actor);
        const previous = await repository.permissions(roleId);
        if (!previous.every((permission) => names.has(permission.name))) throw denied();
        const requested = await repository.permissionIds(ids);
        if (requested.length !== ids.length || !requested.every((permission) => names.has(permission.name))) throw denied();
        return repository.replacePermissions(roleId, ids, actor.person_id);
      });
    },
    async updateRoleSessionPolicy(principal, id, body) {
      const roleId = validate.identifier(id);
      const input = validate.sessionPolicyInput(body);
      return run(principal, async (repository, actor, names) => {
        if (roleId === actor.role_id) throw denied();
        if (!await repository.role(roleId, true)) throw missing('Role not found');
        await assertRoleScope(repository, roleId, actor);
        const previous = await repository.permissions(roleId);
        if (!previous.every((permission) => names.has(permission.name))) throw denied();
        return repository.updateRoleSessionPolicy(roleId, input);
      });
    },
  };
}
module.exports = { createAdministrationWriteService };
