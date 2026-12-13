import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useResource } from '../../shared/use-resource.js'
import { useMutation } from '../../shared/use-mutation.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { requestApi } from '../../shared/api/business.js'
import { useSession } from './context.js'
import { isValidClientPassword } from './session.js'
import { CAREER_OPTIONS, buildExtendedProfilePatch } from './profile-payload.js'

export function ExtendedProfileForm({ profile, isPatient, onSaved }) {
  const id = useId()
  const [validationError, setValidationError] = useState('')
  const mutation = useMutation('/profile', 'PUT', onSaved, { kind: 'update' })
  if (!profile) return null
  function submit(event) {
    event.preventDefault()
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    const { patch, error } = buildExtendedProfilePatch(profile, raw, isPatient)
    if (error) {
      setValidationError(error)
      return
    }
    setValidationError('')
    mutation.save(patch)
  }
  return <form key={JSON.stringify(profile)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}>
      <legend>Địa chỉ và thông tin hồ sơ mở rộng</legend>
      {isPatient && profile.first_visit && <p>Khám lần đầu: <strong>{profile.first_visit}</strong></p>}
      <label htmlFor={`${id}-hamlet`}>Số nhà / thôn / phố<input id={`${id}-hamlet`} name="hamlet_address" maxLength={255} defaultValue={profile.hamlet_address || ''} /></label>
      <label htmlFor={`${id}-commune`}>Xã / phường<input id={`${id}-commune`} name="commune_address" maxLength={100} defaultValue={profile.commune_address || ''} /></label>
      <label htmlFor={`${id}-city`}>Tỉnh / thành phố<input id={`${id}-city`} name="city_address" maxLength={100} defaultValue={profile.city_address || ''} /></label>
      {isPatient && <>
        <label htmlFor={`${id}-career`}>Nghề nghiệp
          <select id={`${id}-career`} name="career" defaultValue={profile.career || ''}>
            <option value="">Chưa ghi nhận</option>
            {CAREER_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label htmlFor={`${id}-ethnic`}>Dân tộc<input id={`${id}-ethnic`} name="ethnic" maxLength={50} defaultValue={profile.ethnic || ''} /></label>
        <label htmlFor={`${id}-bhyt`}>Số thẻ BHYT<input id={`${id}-bhyt`} name="health_insurance_number" maxLength={30} defaultValue={profile.health_insurance_number || ''} /></label>
        <label htmlFor={`${id}-bhyt-exp`}>Hạn BHYT<input id={`${id}-bhyt-exp`} name="health_insurance_validate" type="date" defaultValue={profile.health_insurance_validate || ''} /></label>
        <label htmlFor={`${id}-kin-name`}>Người liên hệ (họ tên & địa chỉ)<input id={`${id}-kin-name`} name="next_of_kin_name" maxLength={1000} defaultValue={profile.next_of_kin_name || ''} /></label>
        <label htmlFor={`${id}-kin-phone`}>SĐT người liên hệ (10 số)<input id={`${id}-kin-phone`} name="next_of_kin_phone" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} defaultValue={profile.next_of_kin_phone || ''} /></label>
      </>}
      <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu hồ sơ mở rộng'}</button>
    </fieldset>
    {validationError && <p role="alert" className="error">{validationError}</p>}
    <MutationStatus mutation={mutation} reload={onSaved} readback={{
      path: '/profile',
      mode: 'update',
      expectedIdField: 'user_id',
      expectedId: profile.user_id,
      fields: [
        ['user_id', 'Mã tài khoản'],
        ['hamlet_address', 'Số nhà / thôn / phố'],
        ['commune_address', 'Xã / phường'],
        ['city_address', 'Tỉnh / thành phố'],
        ...(isPatient ? [
          ['career', 'Nghề nghiệp'],
          ['ethnic', 'Dân tộc'],
          ['health_insurance_number', 'Số thẻ BHYT'],
          ['health_insurance_validate', 'Hạn BHYT'],
          ['next_of_kin_name', 'Người liên hệ'],
          ['next_of_kin_phone', 'SĐT người liên hệ'],
        ] : []),
      ],
      apply: () => onSaved?.(),
    }} />
  </form>
}

export function ProfilePage() {
  const state = useResource('/auth/me')
  const profileState = useResource('/profile')
  const { session, signOut, updateUser } = useSession()
  const navigate = useNavigate()
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const activeControllerRef = useRef(null)
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useEffect(() => () => {
    activeControllerRef.current?.abort()
  }, [])
  const user = state.data?.user_info
  async function saveProfile(event) {
    event.preventDefault()
    if (pending || !session?.id) return
    const requestSessionId = session.id
    const requestToken = session.token
    const form = new FormData(event.currentTarget)
    const data = { full_name: String(form.get('full_name')).trim() }
    if ('phone' in user) data.phone = String(form.get('phone')).trim()
    if ('birth_date' in user) data.birth_date = form.get('birth_date') || null
    if ('gender' in user) data.gender = form.get('gender') || null
    const controller = new AbortController()
    activeControllerRef.current = controller
    setPending('profile'); setError(''); setMessage('')
    try {
      const result = await requestApi('/auth/me', { method: 'PUT', token: requestToken, signal: controller.signal, data })
      if (controller.signal.aborted || sessionRef.current?.id !== requestSessionId) return
      if (!result?.user_info) throw new Error('Không nhận được thông tin tài khoản đã cập nhật.')
      updateUser(result.user_info, requestSessionId)
      state.retry()
      setMessage('Đã cập nhật thông tin cá nhân.')
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== requestSessionId) return
      if (failure.status === 401) signOut(requestSessionId)
      else setError(failure.message)
    } finally {
      if (activeControllerRef.current === controller) activeControllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === requestSessionId) setPending('')
    }
  }
  async function changePassword(event) {
    event.preventDefault()
    if (pending || !session?.id) return
    const requestSessionId = session.id
    const requestToken = session.token
    const form = new FormData(event.currentTarget)
    const oldPassword = String(form.get('old_password'))
    const newPassword = String(form.get('new_password'))
    if (!isValidClientPassword(newPassword)) { setError('Mật khẩu mới cần dài từ 6 đến 72 byte và có ký tự khác khoảng trắng.'); return }
    if (newPassword !== form.get('confirm_password')) { setError('Xác nhận mật khẩu chưa khớp.'); return }
    const controller = new AbortController()
    activeControllerRef.current = controller
    setPending('password'); setError(''); setMessage('')
    try {
      const result = await requestApi('/auth/change-password', {
        method: 'POST', token: requestToken, signal: controller.signal, data: { old_password: oldPassword, new_password: newPassword },
      })
      if (controller.signal.aborted || sessionRef.current?.id !== requestSessionId) return
      if (!result?.reauthenticate) throw new Error('Chưa xác nhận được đổi mật khẩu. Vui lòng kiểm tra lại.')
      if (signOut(requestSessionId)) {
        navigate('/login', { replace: true, state: { notice: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' } })
      }
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== requestSessionId) return
      if (failure.status === 401) signOut(requestSessionId)
      else setError(failure.message)
    } finally {
      if (activeControllerRef.current === controller) activeControllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === requestSessionId) setPending('')
    }
  }
  return <section><h1>Hồ sơ tài khoản</h1><ResourceState {...state} />
    {!state.loading && !state.error && user && <>
      <p>Tên đăng nhập: <strong>{user.username}</strong> · Mã tài khoản: {user.account_id}</p>
      <form onSubmit={saveProfile} className="intake-form" aria-busy={pending === 'profile'}>
        <h2>Thông tin cá nhân</h2>
        <label htmlFor="full-name">Họ và tên<input id="full-name" name="full_name" defaultValue={user.full_name || ''} required maxLength={150} /></label>
        {'phone' in user && <label htmlFor="profile-phone">Số điện thoại<input id="profile-phone" name="phone" defaultValue={user.phone || ''} type="tel" pattern="[0-9]{10}" maxLength={10} required /></label>}
        {'birth_date' in user && <label htmlFor="profile-birth">Ngày sinh<input id="profile-birth" name="birth_date" type="date" defaultValue={user.birth_date || ''} /></label>}
        {'gender' in user && <label htmlFor="profile-gender">Giới tính<select id="profile-gender" name="gender" defaultValue={user.gender || ''}><option value="">Chưa nhập</option><option value="Nam">Nam</option><option value="Nu">Nữ</option></select></label>}
        <button type="submit" disabled={Boolean(pending)}>{pending === 'profile' ? 'Đang lưu…' : 'Lưu thông tin cá nhân'}</button>
      </form>
      <ResourceState {...profileState} />
      {!profileState.loading && !profileState.error && profileState.data && (
        <ExtendedProfileForm profile={profileState.data} isPatient={Boolean(session?.user?.patient_id)} onSaved={profileState.retry} />
      )}
      <form onSubmit={changePassword} className="intake-form" aria-busy={pending === 'password'}>
        <h2>Đổi mật khẩu</h2><p>Đổi mật khẩu làm mất hiệu lực các token cũ. Bạn sẽ cần đăng nhập lại.</p>
        <label htmlFor="old-password">Mật khẩu hiện tại<input id="old-password" name="old_password" type="password" autoComplete="current-password" required /></label>
        <label htmlFor="new-password">Mật khẩu mới (6–72 byte)<input id="new-password" name="new_password" type="password" autoComplete="new-password" required aria-describedby="password-help" /></label>
        <p id="password-help">Ký tự có dấu có thể chiếm nhiều byte; backend tiếp tục kiểm tra mật khẩu.</p>
        <label htmlFor="confirm-password">Nhập lại mật khẩu mới<input id="confirm-password" name="confirm_password" type="password" autoComplete="new-password" required /></label>
        <button type="submit" disabled={Boolean(pending)}>{pending === 'password' ? 'Đang đổi…' : 'Đổi mật khẩu'}</button>
      </form>
    </>}
    {error && <p role="alert" className="error">{error}</p>}{message && <p role="status">{message}</p>}
  </section>
}
