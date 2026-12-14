import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { isSessionActive, sessionHome } from './session.js'
import { useSession } from './context.js'

// Sheet `1.2 login` signs in with `phone`; other values are legacy usernames.
const loginPayload = (login, password) => (/^\d{10}$/.test(login) ? { phone: login, password } : { username: login, password })

export function LoginPage() {
  const location = useLocation()
  const { session, logoutNotice, signIn } = useSession()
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
  if (isSessionActive(session)) return <Navigate to={sessionHome(session.user)} replace />
  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const attemptId = ++attemptRef.current
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    try {
      const result = await requestApi('/auth/login', {
        method: 'POST',
        signal: controller.signal,
        data: loginPayload(String(form.get('username')).trim(), String(form.get('password'))),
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
  return <section className="login-panel">
    <p className="eyebrow">Bệnh nhân và nhân viên y tế</p><h1>Đăng nhập DrMayDay</h1>
    <p>Phiên đăng nhập chỉ được giữ trong bộ nhớ của trang này. Tải lại trang sẽ cần đăng nhập lại.</p>
    {location.state?.notice && <p role="status">{location.state.notice}</p>}
    {!location.state?.notice && logoutNotice && <p role="status">{logoutNotice}</p>}
    <form onSubmit={submit} aria-busy={pending} aria-describedby={error ? 'login-error' : undefined}>
      <label htmlFor="username">Số điện thoại hoặc tên đăng nhập</label>
      <input id="username" name="username" autoComplete="username" required maxLength={100} />
      <label htmlFor="password">Mật khẩu</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      {error && <p role="alert" id="login-error" className="error">{error}</p>}
      <button disabled={pending} type="submit">{pending ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
    </form>
    <p><Link to="/forgot-password">Quên mật khẩu?</Link></p>
    <p>Bạn chưa có tài khoản bệnh nhân? <Link to="/register">Đăng ký tài khoản</Link></p>
  </section>
}
