const { HttpError } = require('../../shared/errors');
const { isValidNewPassword } = require('../../shared/password-policy');

const invalid = () => new HttpError(400, '2003', 'Invalid registration request');
const missing = () => new HttpError(400, '2001', 'Missing required parameter');
const wrongType = () => new HttpError(400, '2002', 'Invalid parameter type');
// Sheet `1.1 signup`: male/female/other. DDL ck_nguoi_gioi_tinh only allows Nam/Nu, so `other` is stored as NULL.
const GENDERS = { Nam: 'Nam', Nu: 'Nu', male: 'Nam', female: 'Nu', other: null };
const VN_MOBILE = /^0[35789]\d{8}$/;

function validateSignup(body, today = new Date().toISOString().slice(0, 10)) {
  const allowed = ['username', 'password', 'confirm_password', 'full_name', 'phone', 'birth_date', 'gender'];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !allowed.includes(key))) throw invalid();
  for (const key of ['full_name', 'phone', 'password']) if (body[key] == null || body[key] === '') throw missing();
  for (const key of ['full_name', 'phone', 'password']) if (typeof body[key] !== 'string') throw wrongType();
  if (!body.full_name.trim() || [...body.full_name.trim()].length > 150 || /[\r\n\0]/.test(body.full_name)) throw invalid();
  if (!VN_MOBILE.test(body.phone)) throw new HttpError(400, '2004', 'Invalid phone number format');
  if (!isValidNewPassword(body.password)) throw invalid();
  if (body.confirm_password !== undefined && body.confirm_password !== body.password) throw invalid();
  // Phone doubles as the login name (nguoi.so_dien_thoai is not UNIQUE, taikhoan.ten_dang_nhap is).
  let username = body.phone;
  if (body.username != null) {
    if (typeof body.username !== 'string' || !body.username.trim() || [...body.username.trim()].length > 100 || /[\r\n\0]/.test(body.username)) throw invalid();
    username = body.username.trim();
    // A phone-shaped username must be the caller's own phone, otherwise it could shadow someone else's phone login.
    if (/^\d{10}$/.test(username) && username !== body.phone) throw invalid();
  }
  if (body.gender != null && !Object.hasOwn(GENDERS, body.gender)) throw invalid();
  const birth = body.birth_date ?? null;
  if (birth !== null) {
    const parsed = typeof birth === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birth) && !birth.startsWith('0000') ? new Date(`${birth}T00:00:00Z`) : null;
    if (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birth || birth > today) throw new HttpError(400, '2006', 'Invalid date format');
  }
  return {
    username, full_name: body.full_name.trim(), phone: body.phone, password: body.password, birth_date: birth,
    gender: body.gender == null ? null : GENDERS[body.gender],
    gender_label: body.gender == null ? null : body.gender === 'Nam' ? 'male' : body.gender === 'Nu' ? 'female' : body.gender,
  };
}
module.exports = { validateSignup, VN_MOBILE };
