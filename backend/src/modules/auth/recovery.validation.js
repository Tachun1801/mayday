const { HttpError } = require('../../shared/errors');
const { isValidNewPassword } = require('../../shared/password-policy');

const PHONE_RE = /^\d{10}$/;
const OTP_RE = /^\d{6}$/;
const fail = (status, code, message) => new HttpError(status, code, message);

function plainObject(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400, '2007', 'Request body invalid');
  if (Object.keys(body).some((key) => !allowed.includes(key))) throw fail(400, '2003', 'Invalid parameter value');
}

function identifierInput(body) {
  const hasPhone = body.phone !== undefined && body.phone !== null && body.phone !== '';
  const hasUsername = body.username !== undefined && body.username !== null && body.username !== '';
  if (!hasPhone && !hasUsername) throw fail(400, '2001', 'Missing required parameter');
  if (hasPhone && hasUsername) throw fail(400, '2003', 'Provide either username or phone, not both');

  let phone = null;
  if (hasPhone) {
    if (typeof body.phone !== 'string') throw fail(400, '2002', 'Invalid phone type');
    phone = body.phone.trim();
    if (!PHONE_RE.test(phone)) throw fail(400, '2004', 'Invalid phone number format');
  }
  let username = null;
  if (hasUsername) {
    if (typeof body.username !== 'string') throw fail(400, '2002', 'Invalid username type');
    username = body.username.trim();
    if (!username || username.length > 100 || username.includes('\0')) throw fail(400, '2003', 'Invalid username');
    if (/^\d+$/.test(username) && !PHONE_RE.test(username)) throw fail(400, '2004', 'Invalid phone number format');
  }
  return { phone, username };
}

function otpCodeInput(body) {
  const raw = body.otp !== undefined ? body.otp : body.code;
  if (raw === undefined || raw === null || raw === '') throw fail(400, '2001', 'Missing verification code');
  if (typeof raw !== 'string') throw fail(400, '3004', 'Verification code is incorrect');
  const otp = raw.trim();
  if (!OTP_RE.test(otp)) throw fail(400, '3004', 'Verification code is incorrect');
  return otp;
}

function forgotPasswordInput(body) {
  plainObject(body, ['phone', 'username']);
  return identifierInput(body);
}

function verifyOtpInput(body) {
  plainObject(body, ['phone', 'username', 'otp', 'code']);
  return { ...identifierInput(body), otp: otpCodeInput(body) };
}

function resetPasswordInput(body) {
  plainObject(body, ['phone', 'username', 'otp', 'code', 'new_password', 'confirm_password']);
  const identity = identifierInput(body);
  const otp = otpCodeInput(body);
  if (body.new_password === undefined || body.new_password === null || body.new_password === '') {
    throw fail(400, '2001', 'Missing new_password');
  }
  if (typeof body.new_password !== 'string') throw fail(400, '2002', 'Invalid password type');
  if (!isValidNewPassword(body.new_password)) throw fail(400, '2003', 'Password must be 6-72 UTF-8 bytes');
  if (body.confirm_password !== undefined) {
    if (typeof body.confirm_password !== 'string') throw fail(400, '2002', 'Invalid confirm_password type');
    if (body.confirm_password !== body.new_password) throw fail(400, '2003', 'Password confirmation does not match');
  }
  return { ...identity, otp, newPassword: body.new_password };
}

module.exports = { forgotPasswordInput, verifyOtpInput, resetPasswordInput };
