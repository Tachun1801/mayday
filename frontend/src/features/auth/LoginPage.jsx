import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { AppIcon } from '../../shared/ui/icons.jsx'
import { PasswordInput } from '../../shared/ui/PasswordInput.jsx'
import { isSessionActive, isStaffPathCompatible, sessionHome } from './session.js'
import { useSession } from './context.js'

// Send `username` so the backend resolves exact username first (including 10-digit usernames whose phone changed)
// and falls back to unique phone lookup when no exact username matches.
const loginPayload = (login, password) => ({ username: login, password })

export function LoginPage() {
  const location = useLocation()
  const { session, logoutNotice, lastSignedOut, signIn } = useSession()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const attemptRef = useRef(0)
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useEffect(() => () => {
    attemptRef.current += 1
    controllerRef.current?.abort()
  }, [])
  if (isSessionActive(session)) {
    const canReuseFrom = !logoutNotice && (
      !lastSignedOut
      || (!lastSignedOut.userInitiated
        && Boolean(lastSignedOut.accountId)
        && String(session.user?.account_id || '') === lastSignedOut.accountId)
    )
    const rawFrom = canReuseFrom ? location.state?.from : null
    const candidate = rawFrom?.pathname ? `${rawFrom.pathname}${rawFrom.search || ''}` : ''
    const isPatientOnly = Boolean(session.user?.patient_id && !session.user?.staff_id)
    const validFrom = Boolean(
      candidate
      && candidate.startsWith('/')
      && !candidate.startsWith('//')
      && !/^\/(login|register|forgot-password)/.test(candidate)
      && (isPatientOnly ? candidate.startsWith('/portal') : isStaffPathCompatible(session.user, candidate)),
    )
    return <Navigate to={validFrom ? candidate : sessionHome(session.user)} replace />
  }
  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const loginVal = String(form.get('username') || '').trim()
    const passwordVal = String(form.get('password') || '')
    if (!loginVal) {
      setError('Vui lòng nhập số điện thoại hoặc tên đăng nhập.')
      return
    }
    if (!passwordVal) {
      setError('Vui lòng nhập mật khẩu.')
      return
    }
    const attemptId = ++attemptRef.current
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    try {
      const result = await requestApi('/auth/login', {
        method: 'POST',
        webSession: true,
        signal: controller.signal,
        data: loginPayload(loginVal, passwordVal),
      })
      if (controller.signal.aborted || attemptRef.current !== attemptId || isSessionActive(sessionRef.current)) return
      signIn(result)
    } catch (failure) {
      if (controller.signal.aborted || attemptRef.current !== attemptId || isSessionActive(sessionRef.current)) return
      setError(failure.status === 401 ? 'Số điện thoại/tên đăng nhập hoặc mật khẩu không đúng.' : failure.message)
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && attemptRef.current === attemptId) setPending(false)
    }
  }
  return (
    <div className="auth-split">
      <div className="auth-showcase">
        <div>
          <div className="auth-showcase-badge">
            <AppIcon name="brand" size={18} />
            <span>DrMayDay</span>
          </div>
          <h2 style={{ marginTop: '1.25rem' }}>Hệ thống Quản lý Khám &amp; Theo dõi Mề đay</h2>
          <p>Đồng hành cùng bác sĩ và người bệnh trong tiếp nhận thăm khám, theo dõi nhật ký triệu chứng hằng ngày và quản lý lịch tái khám.</p>
        </div>
        <div className="auth-showcase-foot">Chuyên khoa Dị ứng – Miễn dịch lâm sàng &amp; Da liễu</div>
      </div>
      <section className="login-panel">
        <p className="eyebrow">Bệnh nhân và nhân viên y tế</p>
        <h1>Đăng nhập DrMayDay</h1>
        <p>Nhập số điện thoại hoặc tên đăng nhập để tiếp tục.</p>
        {location.state?.notice && <p role="status">{location.state.notice}</p>}
        {!location.state?.notice && logoutNotice && <p role="status">{logoutNotice}</p>}
        <form onSubmit={submit} aria-busy={pending} aria-describedby={error ? 'login-error' : undefined} noValidate>
          <label htmlFor="username">Số điện thoại hoặc tên đăng nhập <span className="req-mark" aria-hidden="true">*</span>
            <input id="username" name="username" autoComplete="username" required maxLength={100} />
          </label>
          <div className="password-field">
            <label htmlFor="password">Mật khẩu <span className="req-mark" aria-hidden="true">*</span></label>
            <PasswordInput id="password" name="password" autoComplete="current-password" required />
          </div>
          {error && <p role="alert" id="login-error" className="error">{error}</p>}
          <button disabled={pending} type="submit">{pending ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        </form>
        <div className="auth-links">
          <p><Link to="/forgot-password">Quên mật khẩu?</Link></p>
          <p>Bạn chưa có tài khoản bệnh nhân? <Link to="/register">Đăng ký tài khoản</Link></p>
        </div>
      </section>
    </div>
  )
}
