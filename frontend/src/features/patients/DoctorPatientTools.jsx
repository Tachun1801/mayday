import { useId, useState } from 'react'
import { DataTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { useResource } from '../../shared/use-resource.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { CAREER_OPTIONS } from '../auth/profile-payload.js'
import { buildDoctorCreatePatientPayload, buildDoctorSearchPath } from './doctor-patient-tools.js'

export function DoctorPatientSearchPanel() {
  const { session } = useSession()
  const id = useId()
  const canRead = Boolean(session?.user?.staff_id && hasAllowedAction(session?.user, 'patients.read'))
  const [queryPath, setQueryPath] = useState('')
  const [error, setError] = useState('')
  const state = useResource(queryPath, { enabled: Boolean(canRead && queryPath) })
  if (!canRead) return null

  function submit(event) {
    event.preventDefault()
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    const built = buildDoctorSearchPath(raw, 1, 20)
    if (built.error) {
      setError(built.error)
      return
    }
    setError('')
    setQueryPath(built.path)
  }

  return <details><summary>Tìm kiếm bệnh nhân toàn viện theo giới tính / năm sinh</summary>
    <form onSubmit={submit} className="intake-form">
      <fieldset><legend>Bộ lọc nâng cao</legend>
        <label htmlFor={`${id}-kw`}>Từ khóa (họ tên / SĐT)<input id={`${id}-kw`} name="keyword" maxLength={100} /></label>
        <label htmlFor={`${id}-gender`}>Giới tính
          <select id={`${id}-gender`} name="gender" defaultValue="">
            <option value="">Tất cả</option>
            <option value="male">Nam</option>
            <option value="female">Nữ</option>
          </select>
        </label>
        <label htmlFor={`${id}-min`}>Năm sinh từ<input id={`${id}-min`} name="min_year" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="VD: 1980" /></label>
        <label htmlFor={`${id}-max`}>Năm sinh đến<input id={`${id}-max`} name="max_year" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="VD: 2005" /></label>
        <button type="submit">Tìm kiếm nâng cao</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
    {queryPath && <>
      <ResourceState {...state} />
      {!state.loading && !state.error && (
        <DataTable
          title="Kết quả tìm kiếm bệnh nhân"
          items={Array.isArray(state.data) ? state.data : []}
          idField="user_id"
          columns={[
            ['user_id', 'Mã tài khoản'],
            ['full_name', 'Họ tên'],
            ['phone', 'Số điện thoại'],
            ['gender', 'Giới tính'],
            ['year_of_birth', 'Năm sinh'],
            ['total_records', 'Số hồ sơ'],
          ]}
        />
      )}
    </>}
  </details>
}

export function DoctorCreatePatientForm({ onCreated }) {
  const { session } = useSession()
  const id = useId()
  const canWrite = Boolean(session?.user?.staff_id && hasAllowedAction(session?.user, 'patients.write'))
  const [validationError, setValidationError] = useState('')
  const mutation = useMutation('/doctor/patients', 'POST', onCreated, {
    kind: 'create',
    validateResponse: (data) => Boolean(data && typeof data === 'object' && typeof data.patient_id === 'string' && data.patient_id),
  })
  if (!canWrite) return null

  function submit(event) {
    event.preventDefault()
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    const { payload, error } = buildDoctorCreatePatientPayload(raw)
    if (error) {
      setValidationError(error)
      return
    }
    setValidationError('')
    mutation.save(payload)
  }

  return <details><summary>Tạo tài khoản bệnh nhân tại quầy</summary>
    <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Thông tin bệnh nhân & tài khoản</legend>
        <label htmlFor={`${id}-name`}>Họ và tên<input id={`${id}-name`} name="full_name" required maxLength={150} /></label>
        <label htmlFor={`${id}-phone`}>Số điện thoại VN (làm tên đăng nhập)<input id={`${id}-phone`} name="phone" required pattern="0[35789][0-9]{8}" maxLength={10} inputMode="numeric" /></label>
        <label htmlFor={`${id}-pass`}>Mật khẩu ban đầu (6–72 byte)<input id={`${id}-pass`} name="password" type="password" required minLength={6} maxLength={72} autoComplete="new-password" /></label>
        <label htmlFor={`${id}-confirm`}>Xác nhận mật khẩu<input id={`${id}-confirm`} name="confirm_password" type="password" required minLength={6} maxLength={72} autoComplete="new-password" /></label>
        <label htmlFor={`${id}-gender`}>Giới tính
          <select id={`${id}-gender`} name="gender" defaultValue="">
            <option value="">Chưa nhập</option>
            <option value="male">Nam</option>
            <option value="female">Nữ</option>
            <option value="other">Khác (lưu rỗng theo DB)</option>
          </select>
        </label>
        <label htmlFor={`${id}-career`}>Nghề nghiệp
          <select id={`${id}-career`} name="career" defaultValue="">
            <option value="">Chưa ghi nhận</option>
            {CAREER_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label htmlFor={`${id}-city`}>Tỉnh / thành phố<input id={`${id}-city`} name="city_address" maxLength={100} /></label>
        <label htmlFor={`${id}-bhyt`}>Số thẻ BHYT<input id={`${id}-bhyt`} name="health_insurance_number" maxLength={30} /></label>
        <button type="submit">{mutation.pending ? 'Đang tạo…' : 'Tạo tài khoản bệnh nhân'}</button>
      </fieldset>
      {validationError && <p role="alert" className="error">{validationError}</p>}
      <MutationStatus mutation={mutation} reload={onCreated} readback={{
        path: '/patients',
        paginated: true,
        mode: 'create',
        idField: 'ma_benh_nhan',
        columns: [['ma_benh_nhan', 'Mã bệnh nhân'], ['ho_ten', 'Họ tên'], ['so_dien_thoai', 'Số điện thoại']],
      }} />
    </form>
  </details>
}
