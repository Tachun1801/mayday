import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useResource } from '../../shared/use-resource.js'
import { useMutation } from '../../shared/use-mutation.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { UserAvatarBadge } from '../../shared/ui/UserAvatarBadge.jsx'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { formatFirstExam } from '../../shared/ui/format-value.js'
import { requestApi } from '../../shared/api/business.js'
import { uploadAvatar, IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../shared/api/media.js'
import { useSession } from './context.js'
import { isValidClientPassword } from './session.js'
import { CAREER_OPTIONS, buildExtendedProfilePatch } from './profile-payload.js'
import { NotificationDevicesPanel, OwnSessionsPanel } from './ProfileSecurityPanels.jsx'

export function ProfileAvatarCard({ fullName, hasAvatar = false, onChanged }) {
  const { session, signOut, updateUser } = useSession()
  const id = useId()
  const [pending, setPending] = useState('')
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [avatarOverride, setAvatarOverride] = useState(null)
  const fileInputRef = useRef(null)
  const propHasAvatar = Boolean(hasAvatar)
  const effectiveHasAvatar = avatarOverride && avatarOverride.propValue === propHasAvatar
    ? avatarOverride.value
    : propHasAvatar

  function handleSelect(event) {
    const file = event.currentTarget.files?.[0] || null
    if (!file) {
      setSelectedFile(null)
      return
    }
    if (!IMAGE_TYPES.includes(file.type) || file.size < 1 || file.size > MAX_IMAGE_BYTES) {
      setError('Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP tối đa 5 MB.')
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setError('')
    setSelectedFile(file)
  }

  async function handleUpload(event) {
    event.preventDefault()
    if (!selectedFile || pending || !session?.id) return
    const requestSessionId = session.id
    setPending('upload')
    setError('')
    setNotice('')
    try {
      const uploaded = await uploadAvatar(selectedFile, { token: session.token })
      if (session.user) {
        updateUser({
          ...session.user,
          has_avatar: true,
          avatar_url: uploaded?.avatar_url ?? session.user.avatar_url ?? null,
          avatar_revision: (session.user.avatar_revision || 0) + 1,
        }, requestSessionId)
      }
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setAvatarOverride({ propValue: propHasAvatar, value: true })
      setRevision((v) => v + 1)
      setNotice('Đã cập nhật ảnh đại diện.')
      onChanged?.()
    } catch (failure) {
      if (failure.status === 401) signOut(requestSessionId)
      else setError(failure.message || 'Không thể tải ảnh đại diện lên.')
    } finally {
      setPending('')
    }
  }

  async function handleRemove() {
    if (pending || !session?.id) return
    const requestSessionId = session.id
    setPending('remove')
    setError('')
    setNotice('')
    try {
      await requestApi('/profile/avatar', { method: 'DELETE', token: session.token })
      if (session.user) {
        updateUser({
          ...session.user,
          has_avatar: false,
          avatar_url: null,
          avatar_revision: (session.user.avatar_revision || 0) + 1,
        }, requestSessionId)
      }
      setAvatarOverride({ propValue: propHasAvatar, value: false })
      setConfirmRemove(false)
      setNotice('Đã gỡ ảnh đại diện.')
      onChanged?.()
    } catch (failure) {
      if (failure.status === 401) signOut(requestSessionId)
      else setError(failure.message || 'Không thể gỡ ảnh đại diện.')
    } finally {
      setPending('')
    }
  }

  return (
    <div className="profile-avatar-card">
      <div className="profile-avatar-header">
        <UserAvatarBadge fullName={fullName} hasAvatar={effectiveHasAvatar} token={session?.token || ''} revision={revision} size="lg" />
        <div>
          <h2>Ảnh đại diện</h2>
          <p className="field-hint">Định dạng JPEG, PNG hoặc WebP (tối đa 5 MB).</p>
        </div>
      </div>
      <form onSubmit={handleUpload} className="profile-avatar-actions" aria-busy={Boolean(pending)}>
        <div className="confirm-actions-row">
          <input ref={fileInputRef} id={`${id}-avatar`} name="avatar" type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={Boolean(pending)} onChange={handleSelect} />
          <label htmlFor={`${id}-avatar`} className="button-link secondary">
            Chọn ảnh từ máy…
          </label>
          <span className="field-hint">{selectedFile ? selectedFile.name : 'Chưa chọn tệp nào'}</span>
        </div>
        <div className="button-row">
          <button type="submit" disabled={Boolean(pending) || !selectedFile}>
            {pending === 'upload' ? 'Đang tải ảnh…' : 'Tải ảnh đại diện'}
          </button>
          {effectiveHasAvatar && (
            confirmRemove ? (
              <>
                <button type="button" className="danger" disabled={Boolean(pending)} onClick={handleRemove}>
                  {pending === 'remove' ? 'Đang gỡ…' : 'Xác nhận gỡ ảnh'}
                </button>
                <button type="button" className="secondary" disabled={Boolean(pending)} onClick={() => setConfirmRemove(false)}>
                  Hủy
                </button>
              </>
            ) : (
              <button type="button" className="danger-outline" disabled={Boolean(pending)} onClick={() => setConfirmRemove(true)}>
                Gỡ ảnh đại diện
              </button>
            )
          )}
        </div>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}

export function ProfileSummaryCard({ profile }) {
  if (!profile) return null
  const staff = profile.staff_info
  const patient = profile.patient_info
  if (!staff && !patient) return null

  return (
    <div className="clinical-detail" style={{ marginBottom: '1rem' }}>
      {staff && (
        <dl className="details" style={{ margin: 0 }}>
          {profile.role_name && <div><dt>Vai trò chuyên môn</dt><dd>{formatEnumDisplay(null, profile.role_name)}</dd></div>}
          <div><dt>Chi nhánh</dt><dd>{staff.branch_name || (staff.branch_id ? `#${staff.branch_id}` : 'Chưa ghi nhận')}</dd></div>
          <div><dt>Khoa công tác</dt><dd>{staff.department_name || 'Chưa phân công khoa'}</dd></div>
          <div><dt>Phòng khám</dt><dd>{staff.room_name || 'Chưa phân công phòng'}</dd></div>
          {staff.specialty && <div><dt>Chuyên khoa</dt><dd>{staff.specialty}</dd></div>}
          {staff.academic_degree && <div><dt>Học hàm / học vị</dt><dd>{staff.academic_degree}</dd></div>}
        </dl>
      )}
      {patient && (
        <dl className="details" style={{ margin: 0 }}>
          {patient.health_insurance_number && <div><dt>Số thẻ BHYT</dt><dd>{patient.health_insurance_number}{patient.health_insurance_validate ? ` (đến ${patient.health_insurance_validate})` : ''}</dd></div>}
          <div><dt>Khám lần đầu</dt><dd>{formatFirstExam(patient.first_visit, patient.first_visit_date)}</dd></div>
          <div><dt>Bắt đầu ngoại trú</dt><dd>{patient.outpatient_start_date || '—'}</dd></div>
          <div><dt>Kết thúc ngoại trú</dt><dd>{patient.outpatient_end_date || '—'}</dd></div>
        </dl>
      )}
    </div>
  )
}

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
  const [extendedMessage, setExtendedMessage] = useState('')
  const [error, setError] = useState('')
  const [passwordError, setPasswordError] = useState('')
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
    if ('phone' in user) {
      const trimmedPhone = String(form.get('phone') || '').trim()
      if (trimmedPhone) data.phone = trimmedPhone
    }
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
      profileState.retry()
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
    if (!isValidClientPassword(newPassword)) { setPasswordError('Mật khẩu mới cần từ 6 ký tự trở lên và không chỉ gồm khoảng trắng.'); return }
    if (newPassword !== form.get('confirm_password')) { setPasswordError('Xác nhận mật khẩu chưa khớp.'); return }
    const controller = new AbortController()
    activeControllerRef.current = controller
    setPending('password'); setPasswordError(''); setMessage('')
    try {
      const result = await requestApi('/auth/change-password', {
        method: 'POST', token: requestToken, signal: controller.signal, webSession: true, data: { old_password: oldPassword, new_password: newPassword },
      })
      if (controller.signal.aborted || sessionRef.current?.id !== requestSessionId) return
      if (!result?.reauthenticate) throw new Error('Chưa xác nhận được đổi mật khẩu. Vui lòng kiểm tra lại.')
      if (signOut(requestSessionId)) {
        navigate('/login', { replace: true, state: { notice: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' } })
      }
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== requestSessionId) return
      if (failure.status === 401) signOut(requestSessionId)
      else setPasswordError(failure.message)
    } finally {
      if (activeControllerRef.current === controller) activeControllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === requestSessionId) setPending('')
    }
  }
  return <section><h1>Hồ sơ tài khoản</h1><ResourceState {...state} />
    {!state.loading && !state.error && user && <>
      <div className="clinical-detail" style={{ marginBottom: '1rem' }}>
        Tên đăng nhập: <strong>{user.username}</strong>
      </div>
      <ProfileAvatarCard
        fullName={user.full_name}
        hasAvatar={Boolean(profileState.data?.has_avatar ?? user.has_avatar)}
        onChanged={() => { state.retry(); profileState.retry() }}
      />
      {!profileState.loading && !profileState.error && profileState.data && (
        <ProfileSummaryCard profile={profileState.data} />
      )}
      {error && <p role="alert" className="error">{error}</p>}{message && <p role="status">{message}</p>}
      <form onSubmit={saveProfile} className="intake-form" aria-busy={pending === 'profile'}>
        <fieldset disabled={Boolean(pending)}>
          <legend>Thông tin cá nhân</legend>
          <label htmlFor="full-name">Họ và tên<input id="full-name" name="full_name" defaultValue={user.full_name || ''} required maxLength={150} /></label>
          {'phone' in user && <label htmlFor="profile-phone">Số điện thoại<input id="profile-phone" name="phone" defaultValue={user.phone || ''} type="tel" pattern="[0-9]{10}" maxLength={10} placeholder="09xxxxxxxx (10 chữ số)" title="Số điện thoại gồm đúng 10 chữ số" /></label>}
          {'birth_date' in user && <label htmlFor="profile-birth">Ngày sinh<input id="profile-birth" name="birth_date" type="date" defaultValue={user.birth_date || ''} /></label>}
          {'gender' in user && <label htmlFor="profile-gender">Giới tính<select id="profile-gender" name="gender" defaultValue={user.gender || ''}><option value="">Chưa nhập</option><option value="Nam">Nam</option><option value="Nu">Nữ</option></select></label>}
          <button type="submit" disabled={Boolean(pending)}>{pending === 'profile' ? 'Đang lưu…' : 'Lưu thông tin cá nhân'}</button>
        </fieldset>
      </form>
      <ResourceState {...profileState} />
      {!profileState.loading && !profileState.error && profileState.data && (
        <ExtendedProfileForm
          profile={profileState.data}
          isPatient={Boolean(session?.user?.patient_id)}
          onSaved={() => {
            profileState.retry()
            setExtendedMessage('Đã cập nhật thông tin hồ sơ mở rộng.')
          }}
        />
      )}
      {extendedMessage && <p role="status">{extendedMessage}</p>}
      <form onSubmit={changePassword} className="intake-form" aria-busy={pending === 'password'}>
        <fieldset disabled={Boolean(pending)}>
          <legend>Đổi mật khẩu</legend>
          <label htmlFor="old-password">Mật khẩu hiện tại<input id="old-password" name="old_password" type="password" autoComplete="current-password" required /></label>
          <label htmlFor="new-password">Mật khẩu mới<input id="new-password" name="new_password" type="password" autoComplete="new-password" required aria-describedby="password-help" /></label>
          <label htmlFor="confirm-password">Nhập lại mật khẩu mới<input id="confirm-password" name="confirm_password" type="password" autoComplete="new-password" required /></label>
          <p id="password-help"><small>Sử dụng mật khẩu từ 6 ký tự trở lên và không chỉ gồm khoảng trắng.</small></p>
          <button type="submit" disabled={Boolean(pending)}>{pending === 'password' ? 'Đang đổi…' : 'Đổi mật khẩu'}</button>
        </fieldset>
        {passwordError && <p role="alert" className="error">{passwordError}</p>}
      </form>
      <OwnSessionsPanel />
      <NotificationDevicesPanel />
    </>}
  </section>
}
