const PHONE_RE = /^\d{10}$/
const OTP_RE = /^\d{6}$/

export function buildForgotPayload(rawLogin) {
  const login = String(rawLogin ?? '').trim()
  if (!login) throw new Error('Vui lòng nhập số điện thoại hoặc tên đăng nhập.')
  if (login.length > 100 || login.includes('\0')) throw new Error('Số điện thoại hoặc tên đăng nhập không hợp lệ.')
  if (/^\d+$/.test(login) && !PHONE_RE.test(login)) throw new Error('Số điện thoại phải gồm đúng 10 chữ số.')
  return PHONE_RE.test(login) ? { phone: login } : { username: login }
}

export function buildResetPayload({ login, otp, newPassword, confirmPassword }) {
  const identity = buildForgotPayload(login)
  const code = String(otp ?? '').trim()
  if (!OTP_RE.test(code)) throw new Error('Mã xác minh OTP phải gồm đúng 6 chữ số.')
  const password = String(newPassword ?? '')
  const byteLength = new TextEncoder().encode(password).length
  if (byteLength < 6 || byteLength > 72 || password.includes('\0') || !password.trim()) {
    throw new Error('Mật khẩu mới phải dài 6–72 ký tự hợp lệ và không chỉ gồm khoảng trắng.')
  }
  const confirm = String(confirmPassword ?? '')
  if (confirm !== password) throw new Error('Mật khẩu xác nhận không khớp.')
  return { ...identity, otp: code, new_password: password, confirm_password: confirm }
}

export function formatRecoveryError(failure) {
  if (!failure) return 'Không thể thực hiện yêu cầu khôi phục mật khẩu.'
  if (failure.status === 503) return 'Dịch vụ gửi mã OTP hiện chưa sẵn sàng. Vui lòng thử lại sau hoặc liên hệ quản trị.'
  if (failure.status === 429) return 'Bạn đã thao tác quá nhiều lần. Vui lòng chờ một lát rồi thử lại.'
  if (failure.status === 404) return 'Không tìm thấy tài khoản đang hoạt động khớp thông tin đã nhập.'
  if (failure.code === '9993') return 'Mã OTP không đúng hoặc đã hết hạn.'
  return failure.message || 'Không thể thực hiện yêu cầu khôi phục mật khẩu.'
}
