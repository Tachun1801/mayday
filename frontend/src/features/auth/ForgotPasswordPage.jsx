import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { PasswordInput } from '../../shared/ui/PasswordInput.jsx'
import { isSessionActive, sessionHome } from './session.js'
import { useSession } from './context.js'
import { buildForgotPayload, buildResetPayload, formatRecoveryError } from './recovery-payload.js'

export function ForgotPasswordPage() {
  const { session } = useSession()
  const navigate = useNavigate()
  const [step, setStep] = useState('request')
  const [login, setLogin] = useState('')
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const controllerRef = useRef(null)

  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  if (isSessionActive(session)) return <Navigate to={sessionHome(session.user)} replace />

  async function submitRequest(event) {
    event.preventDefault()
    if (pending) return
    let payload
    try {
      payload = buildForgotPayload(login)
    } catch (validationError) {
      setError(validationError.message)
      return
    }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    try {
      await requestApi('/auth/forgot-password', { method: 'POST', signal: controller.signal, data: payload })
      if (controller.signal.aborted) return
      setStep('reset')
      setNotice('Đã gửi mã OTP 6 chữ số qua Telegram Bot. Mã có hiệu lực trong 5 phút.')
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(formatRecoveryError(failure))
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  async function submitReset(event) {
    event.preventDefault()
    if (pending) return
    let payload
    try {
      payload = buildResetPayload({ login, otp, newPassword, confirmPassword })
    } catch (validationError) {
      setError(validationError.message)
      return
    }
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    try {
      await requestApi('/auth/reset-password', { method: 'POST', signal: controller.signal, data: payload })
      if (controller.signal.aborted) return
      navigate('/login', { replace: true, state: { notice: 'Đã đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.' } })
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(formatRecoveryError(failure))
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return <section className="login-panel">
    <div className="step-pills" aria-hidden="true">
      <span className={`step-pill ${step === 'request' ? 'active' : 'done'}`}>1. Nhận mã xác minh</span>
      <span className={`step-pill ${step === 'reset' ? 'active' : ''}`}>2. Đặt mật khẩu mới</span>
    </div>
    <p className="eyebrow">Khôi phục tài khoản</p>
    <h1>Quên mật khẩu</h1>
    <p>Nhập số điện thoại hoặc tên đăng nhập để nhận mã xác minh OTP 6 chữ số qua Telegram (mã có hiệu lực trong 5 phút).</p>
    {notice && <p role="status">{notice}</p>}
    {step === 'request' ? (
      <form onSubmit={submitRequest} aria-busy={pending} aria-describedby={error ? 'recovery-error' : undefined} noValidate>
        <label htmlFor="recovery-login">Số điện thoại hoặc tên đăng nhập <span className="req-mark" aria-hidden="true">*</span>
          <input id="recovery-login" name="login" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required maxLength={100} placeholder="Nhập SĐT 10 số hoặc tên đăng nhập" />
        </label>
        {error && <p role="alert" id="recovery-error" className="error">{error}</p>}
        <button disabled={pending} type="submit">{pending ? 'Đang gửi mã OTP…' : 'Gửi mã OTP'}</button>
      </form>
    ) : (
      <form onSubmit={submitReset} aria-busy={pending} aria-describedby={error ? 'recovery-error' : undefined} noValidate>
        <label htmlFor="recovery-otp">Mã OTP 6 chữ số <span className="req-mark" aria-hidden="true">*</span>
          <input id="recovery-otp" className="otp-input" name="otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ''))} placeholder="000000" required />
        </label>
        <div className="password-field">
          <label htmlFor="recovery-new-password">Mật khẩu mới (tối thiểu 6 ký tự) <span className="req-mark" aria-hidden="true">*</span></label>
          <PasswordInput id="recovery-new-password" name="new_password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Nhập mật khẩu mới" required />
        </div>
        <div className="password-field">
          <label htmlFor="recovery-confirm-password">Xác nhận mật khẩu mới <span className="req-mark" aria-hidden="true">*</span></label>
          <PasswordInput id="recovery-confirm-password" name="confirm_password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Nhập lại mật khẩu mới" required />
        </div>
        {error && <p role="alert" id="recovery-error" className="error">{error}</p>}
        <div className="confirm-actions-row">
          <button disabled={pending} type="submit">{pending ? 'Đang đặt lại mật khẩu…' : 'Xác nhận đặt lại mật khẩu'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => { setStep('request'); setError(''); setNotice('') }}>Gửi lại mã khác</button>
        </div>
      </form>
    )}
    <div className="auth-links">
      <p><Link to="/login">← Quay lại đăng nhập</Link></p>
    </div>
  </section>
}
