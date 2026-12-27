// Slide 3 read-side logic: response shapes, pagination rules and the user detail view (patients get the full profile, staff the summary).
const { HttpError } = require('../../shared/errors');
const { identifier } = require('./administration-write.validation');
const { createAdministrationRepository } = require('./administration.repository');
const { createProfileRepository } = require('../auth/profile.repository');
const { present } = require('../auth/profile.service');

const GENDER_OUT = { Nam: 'male', Nu: 'female' };
const basic = (row) => ({
  user_id: row.user_id,
  full_name: row.full_name,
  phone: row.phone,
  role_id: row.role_id,
  role_name: row.role_name ?? null,
  role_display_name: row.role_display_name ?? null,
  is_active: row.is_active ? 1 : 0,
  user_type: row.user_type,
  department_id: row.department_id ?? null,
  department_name: row.department_name ?? null,
  room_id: row.room_id ?? null,
  room_name: row.room_name ?? null,
});
const staffDetail = (row) => {
  const hasAvatar = Boolean(row.avatar_path);
  return {
    ...basic(row),
    user_type: 'staff',
    role_name: row.role_name ?? null,
    role_display_name: row.role_display_name ?? null,
    username: row.username,
    gender: GENDER_OUT[row.gender] ?? null,
    year_of_birth: row.birth_date ? Number(row.birth_date.slice(0, 4)) : null,
    has_avatar: hasAvatar,
    avatar_url: hasAvatar && row.user_id ? `/api/v1/users/${row.user_id}/avatar` : null,
    branch_id: row.branch_id,
    branch_name: row.branch_name ?? null,
    department_id: row.department_id ?? null,
    department_name: row.department_name ?? null,
    room_id: row.room_id ?? null,
    room_name: row.room_name ?? null,
    patient_info: null,
    staff_info: {
      branch_id: row.branch_id ?? null,
      branch_name: row.branch_name ?? null,
      department_id: row.department_id ?? null,
      department_name: row.department_name ?? null,
      room_id: row.room_id ?? null,
      room_name: row.room_name ?? null,
    },
  };
};
function page(query) {
  const pageText = query.page ?? '1', limitText = query.limit ?? '20';
  if (typeof pageText !== 'string' || !/^[1-9]\d*$/.test(pageText) || typeof limitText !== 'string' || !/^[1-9]\d*$/.test(limitText)) throw new HttpError(400, '2003', 'Invalid pagination');
  const number = Number(pageText), limit = Number(limitText);
  if (!Number.isSafeInteger(number) || limit > 100 || !Number.isSafeInteger((number - 1) * limit)) throw new HttpError(400, '2003', 'Invalid pagination');
  return { page: number, limit };
}

function createSheetAdminReadService(pool) {
  const repository = createAdministrationRepository(pool);
  const profiles = createProfileRepository(pool);
  return {
    async listUsers(auth, query) {
      const { page: number, limit } = page(query);
      const roleId = query.role_id === undefined ? null : identifier(query.role_id);
      const userType = query.user_type === undefined || query.user_type === '' ? null : query.user_type;
      if (userType !== null && !['patient', 'staff'].includes(userType)) throw new HttpError(400, '2003', 'Invalid user_type filter');
      const result = await repository.users(auth.staff_id, number, limit, roleId, userType);
      return { items: result.items.map(basic), total: result.total };
    },
    listRoles: () => repository.roleList(),
    listPermissions: () => repository.permissionList(),
    async rolePermissionsOf(rawRoleId) {
      const roleId = identifier(rawRoleId);
      if (!await repository.roleExists(roleId)) throw new HttpError(404, null, 'Role not found');
      return repository.rolePermissionDetails(roleId);
    },
    // Read-back after the write service created the role.
    async roleSummary(roleId) {
      const role = (await repository.roleList()).find((item) => item.id === roleId);
      return { id: roleId, name: role?.name ?? null, description: role?.description ?? null };
    },
    async userDetail(staffId, id) {
      const row = await repository.user(staffId, id);
      if (!row) throw new HttpError(404, '3007', 'User account not found');
      if (!row.is_patient) return staffDetail(row);
      const profile = await profiles.read(row.person_id);
      return { ...present({ account_id: row.user_id, role_id: row.role_id, patient_id: row.person_id }, profile), username: row.username, is_active: row.is_active ? 1 : 0, user_type: 'patient' };
    },
  };
}

module.exports = { createSheetAdminReadService };
