import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { PasswordInput } from '../../shared/ui/PasswordInput.jsx'
import { todayInVietnam } from '../patient-portal/portal.js'
import { useSession } from './context.js'
import { isSessionActive, isValidClientPassword, sessionHome } from './session.js'

export function SignupPage() {
  const { session } = useSession()
  const request = useRef(null)
  const [pending, setPending] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false), [uncertain, setUncertain] = useState(false)
  useEffect(() => () => request.current?.abort(), [])
  if (isSessionActive(session)) return <Navigate to={sessionHome(session.user)} replace />
  const maxBirthDate = todayInVietnam()
  async function submit(event) {
    event.preventDefault()
    if (request.current || uncertain) return
    const form = new FormData(event.currentTarget)
    const fullName = String(form.get('full_name') || '').trim()
    const phone = String(form.get('phone') || '').trim()
    const birthDate = String(form.get('birth_date') || '').trim()
    const password = String(form.get('password') || '')
    if (!fullName) { setError('Vui lòng nhập họ và tên.'); return }
    if (!/^0[35789][0-9]{8}$/.test(phone)) { setError('Số điện thoại phải gồm đúng 10 chữ số di động Việt Nam (đầu 03, 05, 07, 08 hoặc 09).'); return }
    if (birthDate && birthDate > maxBirthDate) { setError('Ngày sinh không được lớn hơn ngày hiện tại.'); return }
    if (password !== form.get('confirm')) { setError('Xác nhận mật khẩu chưa khớp.'); return }
    if (!isValidClientPassword(password)) { setError('Mật khẩu cần dài từ 6 đến 72 ký tự (hỗ trợ tiếng Việt, có ký tự khác khoảng trắng).'); return }
    const controller = new AbortController(); request.current = controller; setPending(true); setError('')
    try {
      const rawUsername = String(form.get('username') || '').trim()
      const result = await requestApi('/auth/signup', { method: 'POST', signal: controller.signal, data: {
        username: rawUsername || phone, password, full_name: fullName,
        phone, birth_date: birthDate || null, gender: form.get('gender') || null,
      } })
      if (controller.signal.aborted) return
      if (![result?.account_id, result?.patient_id].every((value) => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n)) throw new Error('Chưa xác nhận được kết quả đăng ký. Hãy thử đăng nhập trước khi đăng ký lại.')
      event.target.reset(); setDone(true)
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(failure.status === 404 ? 'Đăng ký trực tuyến hiện chưa được cơ sở y tế bật.' : failure.message)
      // A lost response can follow COMMIT. Keep the form locked rather than
      // creating another identity automatically; login is the recovery path.
      if (![400, 403, 404, 409, 429].includes(failure.status)) setUncertain(true)
    } finally { if (!controller.signal.aborted) { request.current = null; setPending(false) } }
  }
  return <section className="login-panel"><p className="eyebrow">Dành cho bệnh nhân</p><h1>Đăng ký tài khoản</h1>
    {done ? <div role="status" className="clinical-detail"><h2>Đã tạo tài khoản</h2><p>Bạn có thể đăng nhập để gửi khai báo trước khám hoặc cung cấp tên đăng nhập và số điện thoại khi đến cơ sở y tế để tiếp nhận hồ sơ lần đầu.</p></div> : <>
      <p>Tạo tài khoản cổng bệnh nhân để gửi khai báo triệu chứng, tải ảnh tổn thương và theo dõi lịch khám.</p>
      <form className="intake-form" onSubmit={submit} aria-busy={pending} noValidate>
        <fieldset disabled={pending || uncertain}><legend>Thông tin tài khoản bệnh nhân</legend>
          <label htmlFor="signup-name">Họ và tên <span className="req-mark" aria-hidden="true">*</span><input id="signup-name" name="full_name" autoComplete="name" required maxLength={150} placeholder="VD: Nguyễn Văn An" /></label>
          <label htmlFor="signup-phone">Số điện thoại (10 số VN) <span className="req-mark" aria-hidden="true">*</span><input id="signup-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" required pattern="0[35789][0-9]{8}" maxLength={10} placeholder="09xxxxxxxx (đầu 03/05/07/08/09)" title="Số điện thoại gồm 10 chữ số, bắt đầu bằng 03/05/07/08/09" /></label>
          <label htmlFor="signup-birth">Ngày sinh (không bắt buộc)<input id="signup-birth" name="birth_date" type="date" autoComplete="bday" max={maxBirthDate} /></label>
          <label htmlFor="signup-gender">Giới tính (không bắt buộc)<select id="signup-gender" name="gender"><option value="">Chưa nhập / Khác</option><option value="Nam">Nam</option><option value="Nu">Nữ</option></select></label>
          <label htmlFor="signup-username">Tên đăng nhập (không bắt buộc)<input id="signup-username" name="username" autoComplete="username" maxLength={100} placeholder="Mặc định dùng SĐT nếu để trống" /></label>
          <div className="password-field">
            <label htmlFor="signup-password">Mật khẩu (tối thiểu 6 ký tự) <span className="req-mark" aria-hidden="true">*</span></label>
            <PasswordInput id="signup-password" name="password" autoComplete="new-password" required placeholder="Tối thiểu 6 ký tự" />
          </div>
          <div className="password-field">
            <label htmlFor="signup-confirm">Nhập lại mật khẩu <span className="req-mark" aria-hidden="true">*</span></label>
            <PasswordInput id="signup-confirm" name="confirm" autoComplete="new-password" required placeholder="Nhập lại mật khẩu" />
          </div>
          <button disabled={pending} type="submit">{pending ? 'Đang đăng ký…' : 'Tạo tài khoản bệnh nhân'}</button>
        </fieldset>
      </form>{error && <p className="error" role="alert">{error}</p>}
      {uncertain && <p role="status">Chưa rõ tài khoản đã được tạo hay chưa. Vui lòng thử đăng nhập hoặc liên hệ cơ sở y tế trước khi đăng ký lại.</p>}
    </>}
    <div className="auth-links">
      <p>Đã có tài khoản? <Link to="/login">Đăng nhập</Link></p>
    </div>
  </section>
}
