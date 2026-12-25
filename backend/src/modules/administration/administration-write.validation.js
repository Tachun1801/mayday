const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');
const { isValidNewPassword } = require('../../shared/password-policy');
function invalid() { return new HttpError(400, '2003', 'Invalid administration request'); }
function object(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !allowed.includes(key))) throw invalid();
  return value;
}
function text(value, max, required = false) {
  if (value == null && !required) return null;
  if (typeof value !== 'string' || value.includes('\0') || [...value].length > max || (required && !value.trim())) throw invalid();
  return value.trim();
}
function identifier(value) {
  // Sheet ids are `int`; JSON clients send numbers. Unsafe integers must arrive as strings.
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) value = String(value);
  if (!isBigintId(value)) throw invalid();
  return value;
}
const STAFF_GENDERS = { Nam: 'Nam', Nu: 'Nu', male: 'Nam', female: 'Nu', other: null };
function activeFlag(value) {
  if (value === 1 || value === true) return true;
  if (value === 0 || value === false) return false;
  throw invalid();
}
function staffInput(body) {
  object(body, ['username', 'password', 'full_name', 'phone', 'role_id', 'gender', 'branch_id', 'department_id', 'room_id', 'is_active']);
  for (const key of ['full_name', 'phone', 'password', 'role_id']) if (body[key] == null || body[key] === '') throw new HttpError(400, '2001', 'Missing required parameter');
  const fullName = text(body.full_name, 150, true);
  if (!isValidNewPassword(body.password) || typeof body.phone !== 'string' || !/^\d{10}$/.test(body.phone)) throw invalid();
  let username = body.phone;
  if (body.username != null) {
    username = text(body.username, 100, true);
    if (/^\d{10}$/.test(username) && username !== body.phone) throw invalid();
  }
  if (body.gender != null && !Object.hasOwn(STAFF_GENDERS, body.gender)) throw invalid();
  const departmentId = body.department_id == null ? null : identifier(body.department_id);
  const roomId = body.room_id == null ? null : identifier(body.room_id);
  if (body.department_id === null && roomId !== null) throw invalid();
  return {
    username, password: body.password, full_name: fullName, phone: body.phone, role_id: identifier(body.role_id),
    gender: body.gender == null ? null : STAFF_GENDERS[body.gender],
    branch_id: body.branch_id == null ? null : identifier(body.branch_id),
    department_id: departmentId,
    room_id: roomId,
    is_active: body.is_active === undefined ? true : activeFlag(body.is_active),
  };
}
function assignInput(body) {
  object(body, ['branch_id', 'department_id', 'room_id']);
  if (!Object.hasOwn(body, 'department_id') || body.department_id === '') throw new HttpError(400, '2001', 'Missing required parameter');
  const branchId = body.branch_id == null ? null : identifier(body.branch_id);
  const departmentId = body.department_id === null ? null : identifier(body.department_id);
  const roomId = body.room_id == null ? null : identifier(body.room_id);
  if (departmentId === null && roomId !== null) throw invalid();
  return { branch_id: branchId, department_id: departmentId, room_id: roomId };
}
function accountPatch(body) {
  object(body, ['full_name', 'gender', 'role_id', 'is_active']);
  if (!Object.keys(body).length) throw invalid();
  const result = {};
  if (Object.hasOwn(body, 'full_name')) result.full_name = text(body.full_name, 150, true);
  if (Object.hasOwn(body, 'gender')) {
    if (body.gender !== null && !Object.hasOwn(STAFF_GENDERS, body.gender)) throw invalid();
    result.gender = body.gender === null ? null : STAFF_GENDERS[body.gender];
  }
  if (Object.hasOwn(body, 'role_id')) result.role_id = identifier(body.role_id);
  if (Object.hasOwn(body, 'is_active')) result.is_active = activeFlag(body.is_active);
  return result;
}
function permissionInput(body, partial = false) {
  object(body, ['name', 'description']);
  if (partial && !Object.keys(body).length) throw new HttpError(400, '2001', 'Missing required parameter');
  if (!partial && body.name == null) throw new HttpError(400, '2001', 'Missing required parameter');
  const result = {};
  if (!partial || Object.hasOwn(body, 'name')) result.name = text(body.name, 100, true);
  if (Object.hasOwn(body, 'description')) result.description = text(body.description, 8000);
  return result;
}
function roleInput(body) {
  object(body, ['name', 'description', 'parent_role_id']);
  if (body.name == null) throw new HttpError(400, '2001', 'Missing required parameter');
  // vaitro has no parent column (schema frozen), so a hierarchy cannot be stored.
  if (body.parent_role_id != null) throw new HttpError(400, '2003', 'parent_role_id is not supported by the database schema');
  const name = text(body.name, 50, true);
  return { ten_vai_tro: name, ten_hien_thi: name, mo_ta_vai_tro: text(body.description, 8000) };
}
function grantInput(body) {
  object(body, ['role_id', 'permissions']);
  if (body.role_id == null || body.permissions == null) throw new HttpError(400, '2001', 'Missing required parameter');
  if (!Array.isArray(body.permissions) || !body.permissions.length || body.permissions.length > 1000) throw invalid();
  const ids = body.permissions.map(identifier);
  if (new Set(ids).size !== ids.length) throw invalid();
  return { role_id: identifier(body.role_id), permission_ids: ids };
}
function sessionPolicyInput(body) {
  object(body, ['refresh_ttl_days', 'absolute_ttl_days', 'refresh_ttl_hours', 'absolute_ttl_hours']);
  const hasDays = body.refresh_ttl_days != null || body.absolute_ttl_days != null;
  const hasHours = body.refresh_ttl_hours != null || body.absolute_ttl_hours != null;
  if (hasDays && hasHours) throw invalid();
  if (!hasDays && !hasHours) {
    throw new HttpError(400, '2001', 'Missing required parameter');
  }
  if (hasHours) {
    if (body.refresh_ttl_hours == null || body.absolute_ttl_hours == null) {
      throw new HttpError(400, '2001', 'Missing required parameter');
    }
    const refreshHours = body.refresh_ttl_hours;
    const absoluteHours = body.absolute_ttl_hours;
    if (
      !Number.isInteger(refreshHours)
      || !Number.isInteger(absoluteHours)
      || refreshHours < 1
      || absoluteHours < refreshHours
      || absoluteHours > 8760
    ) {
      throw invalid();
    }
    return { refresh_ttl_hours: refreshHours, absolute_ttl_hours: absoluteHours };
  }
  if (body.refresh_ttl_days == null || body.absolute_ttl_days == null) {
    throw new HttpError(400, '2001', 'Missing required parameter');
  }
  const refreshDays = body.refresh_ttl_days;
  const absoluteDays = body.absolute_ttl_days;
  if (
    !Number.isInteger(refreshDays)
    || !Number.isInteger(absoluteDays)
    || refreshDays < 1
    || absoluteDays < refreshDays
    || absoluteDays > 365
  ) {
    throw invalid();
  }
  return { refresh_ttl_days: refreshDays, absolute_ttl_days: absoluteDays };
}
module.exports = { invalid, object, text, identifier, staffInput, assignInput, accountPatch, permissionInput, roleInput, grantInput, sessionPolicyInput };
