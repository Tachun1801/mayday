import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildForgotPayload, buildResetPayload, formatRecoveryError } from '../src/features/auth/recovery-payload.js'

test('buildForgotPayload maps 10-digit phone vs username and rejects empty input', () => {
  assert.deepEqual(buildForgotPayload(' 0912345678 '), { phone: '0912345678' })
  assert.deepEqual(buildForgotPayload(' 0123456789 '), { phone: '0123456789' })
  assert.deepEqual(buildForgotPayload(' bac_si_1 '), { username: 'bac_si_1' })
  assert.throws(() => buildForgotPayload('   '), /Vui lòng nhập/)
})

test('buildResetPayload validates 6-digit OTP, password length and confirmation', () => {
  assert.deepEqual(
    buildResetPayload({ login: '0912345678', otp: '482913', newPassword: 'NewPassword1', confirmPassword: 'NewPassword1' }),
    { phone: '0912345678', otp: '482913', new_password: 'NewPassword1', confirm_password: 'NewPassword1' },
  )
  assert.throws(() => buildResetPayload({ login: 'u1', otp: '123', newPassword: 'NewPassword1', confirmPassword: 'NewPassword1' }), /6 chữ số/)
  assert.throws(() => buildResetPayload({ login: 'u1', otp: '482913', newPassword: '123', confirmPassword: '123' }), /6–72/)
  assert.throws(() => buildResetPayload({ login: 'u1', otp: '482913', newPassword: 'NewPassword1', confirmPassword: 'OtherPassword' }), /không khớp/)
})

test('formatRecoveryError gives clear Vietnamese messages for 503, 429, 404, and OTP errors', () => {
  assert.match(formatRecoveryError({ status: 503, message: 'err' }), /chưa sẵn sàng|OTP/)
  assert.match(formatRecoveryError({ status: 429, message: 'err' }), /nhiều lần|chờ/)
  assert.match(formatRecoveryError({ status: 404, message: 'err' }), /Không tìm thấy/)
})

test('S3-01: buildForgotPayload routes 10-digit strings to phone and non-10-digit strings to username', () => {
  assert.deepEqual(buildForgotPayload('0123456'), { username: '0123456' })
  assert.deepEqual(buildForgotPayload('01234567890'), { username: '01234567890' })
  assert.deepEqual(buildForgotPayload('0912345678'), { phone: '0912345678' })
  assert.deepEqual(buildForgotPayload('bs1'), { username: 'bs1' })
})
