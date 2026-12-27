import { useId, useState } from 'react'
import { DataTable, Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { useResource } from '../../shared/use-resource.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction, isDoctorRole, isNurseRole } from '../auth/session.js'
import { CAREER_OPTIONS } from '../auth/profile-payload.js'
import { buildAdminCreatePatientUserPayload, buildDoctorCreatePatientPayload, buildDoctorSearchPath } from './doctor-patient-tools.js'

function normalizeSearchRows(rows) {
  if (!Array.isArray(rows)) return rows
  const total = rows.length ? Number(rows[0]?.total_records ?? rows.pagination?.total ?? rows.length) : 0
  return { items: rows, total: Number.isFinite(total) ? total : rows.length }
}

export function DoctorPatientSearchPanel() {
  const { session } = useSession()
  const id = useId()
  const canRead = Boolean(session?.user?.staff_id && hasAllowedAction(session?.user, 'patients.read'))
  const [filters, setFilters] = useState(null)
  const [page, setPage] = useState(1)
  const [searchRevision, setSearchRevision] = useState(0)
  const [error, setError] = useState('')
  const queryPath = filters ? buildDoctorSearchPath(filters, page, 20).path : ''
  const state = useResource(queryPath, { enabled: Boolean(canRead && queryPath), refreshKey: searchRevision })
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
    setFilters(raw)
    setPage(1)
    setSearchRevision((value) => value + 1)
  }

  const items = Array.isArray(state.data) ? state.data : []
  const total = items.length ? Number(items[0]?.total_records || items.length) : 0

  return <details><summary>Tìm kiếm bệnh nhân toàn viện theo giới tính / năm sinh</summary>
    <form onSubmit={submit} className="intake-form">
      <fieldset><legend>Bộ lọc nâng cao</legend>
        <label htmlFor={`${id}-kw`}>Từ khóa (họ tên / SĐT)<input id={`${id}-kw`} name="keyword" maxLength={100} /></label>
        <label htmlFor={`${id}-gender`}>Giới tính
          <select id={`${id}-gender`} name="gender" defaultValue="">
            <option value="">Tất cả</option>
            <option value="male">Nam</option>
            <option value="female">Nữ</option>
            <option value="other">Khác / chưa rõ</option>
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
      {!state.loading && !state.error && <>
        <p role="status">Tổng số bệnh nhân khớp bộ lọc: {Number.isFinite(total) ? total : items.length}</p>
        <DataTable
          title="Kết quả tìm kiếm bệnh nhân"
          items={items}
          idField="user_id"
          emptyMessage="Không tìm thấy bệnh nhân khớp bộ lọc."
          detailBase={isDoctorRole(session?.user) || isNurseRole(session?.user) ? '/patients' : undefined}
          renderDetails={!isDoctorRole(session?.user) && !isNurseRole(session?.user) ? (row) => (
            <dl className="detail-grid">
              <div><dt>Mã bệnh nhân</dt><dd>#{row.user_id}</dd></div>
              <div><dt>Họ tên</dt><dd>{row.full_name || '—'}</dd></div>
              <div><dt>Số điện thoại</dt><dd>{row.phone || '—'}</dd></div>
              <div><dt>Năm sinh</dt><dd>{row.year_of_birth || '—'}</dd></div>
            </dl>
          ) : undefined}
          columns={[
            ['user_id', 'Mã bệnh nhân'],
            ['full_name', 'Họ tên'],
            ['phone', 'Số điện thoại'],
            ['gender', 'Giới tính'],
            ['year_of_birth', 'Năm sinh'],
          ]}
        />
        {(items.length > 0 || page > 1) && <Pagination page={page} total={total} onChange={setPage} title="kết quả tìm kiếm bệnh nhân" />}
      </>}
    </>}
  </details>
}

export function DoctorCreatePatientForm({ onCreated, showSearchHint = true }) {
  const { session } = useSession()
  const id = useId()
  const user = session?.user
  const canAccountsWrite = Boolean(user?.staff_id && hasAllowedAction(user, 'accounts.write'))
  const canPatientsWrite = Boolean(user?.staff_id && hasAllowedAction(user, 'patients.write'))
  const canPermissionsRead = Boolean(user?.staff_id && hasAllowedAction(user, 'permissions.read'))
  const useDoctorEndpoint = Boolean((isDoctorRole(user) || isNurseRole(user)) && canPatientsWrite)
  const useAdminEndpoint = Boolean(!useDoctorEndpoint && !isDoctorRole(user) && !isNurseRole(user) && canAccountsWrite)
  const rolesState = useResource('/roles', { enabled: Boolean(useAdminEndpoint && canPermissionsRead) })
  const roleRows = Array.isArray(rolesState.data)
    ? rolesState.data
    : (Array.isArray(rolesState.data?.items) ? rolesState.data.items : [])
  const patientRole = roleRows.find((r) => (r.name || r.ten_vai_tro) === 'benh_nhan')
  const patientRoleId = String(patientRole?.id ?? patientRole?.ma_vai_tro ?? '4')
  const endpoint = useDoctorEndpoint ? '/doctor/patients' : '/admin/users'
  const [validationError, setValidationError] = useState('')
  const [createdNotice, setCreatedNotice] = useState('')
  const mutation = useMutation(endpoint, 'POST', (data) => {
    const pid = data?.patient_id || data?.account_id || data?.user_id || ''
    const phone = data?.phone || ''
    setCreatedNotice(
      isNurseRole(user) && useDoctorEndpoint
        ? `Đã tạo bệnh nhân #${pid} (${phone}). Bệnh nhân sẽ hiện trong danh sách của bạn sau khi bác sĩ cùng chi nhánh tiếp nhận.`
        : showSearchHint && useDoctorEndpoint
        ? `Đã tạo bệnh nhân #${pid} (${phone}). Bạn có thể tra cứu ở khung Tìm kiếm bệnh nhân toàn viện.`
        : `Đã tạo tài khoản bệnh nhân #${pid}${phone ? ` (${phone})` : ''}.`,
    )
    return onCreated?.(data)
  }, {
    kind: 'create',
    context: (payload) => ({ full_name: payload.full_name, phone: payload.phone }),
    validateResponse: (data) => Boolean(data && typeof data === 'object' && (data.patient_id || data.account_id || data.user_id)),
  })
  if (!useDoctorEndpoint && !useAdminEndpoint) return null

  const contextPhone = mutation.recovery.context?.phone
  const readbackPath = useDoctorEndpoint
    ? (contextPhone ? `/doctor/patients/search?keyword=${encodeURIComponent(contextPhone)}` : '/doctor/patients/search')
    : '/admin/users?user_type=patient'

  function submit(event) {
    event.preventDefault()
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    const { payload, error } = useDoctorEndpoint
      ? buildDoctorCreatePatientPayload(raw)
      : buildAdminCreatePatientUserPayload(raw, patientRoleId)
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
        <label htmlFor={`${id}-pass`}>Mật khẩu ban đầu (tối thiểu 6 ký tự)<input id={`${id}-pass`} name="password" type="password" required minLength={6} maxLength={72} autoComplete="new-password" /></label>
        <label htmlFor={`${id}-confirm`}>Xác nhận mật khẩu<input id={`${id}-confirm`} name="confirm_password" type="password" required minLength={6} maxLength={72} autoComplete="new-password" /></label>
        <label htmlFor={`${id}-gender`}>Giới tính
          <select id={`${id}-gender`} name="gender" defaultValue="">
            <option value="">Chưa nhập</option>
            <option value="male">Nam</option>
            <option value="female">Nữ</option>
            <option value="other">Khác / chưa ghi nhận</option>
          </select>
        </label>
        {useDoctorEndpoint && <>
          <label htmlFor={`${id}-career`}>Nghề nghiệp
            <select id={`${id}-career`} name="career" defaultValue="">
              <option value="">Chưa ghi nhận</option>
              {CAREER_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label htmlFor={`${id}-city`}>Tỉnh / thành phố<input id={`${id}-city`} name="city_address" maxLength={100} /></label>
          <label htmlFor={`${id}-bhyt`}>Số thẻ BHYT<input id={`${id}-bhyt`} name="health_insurance_number" maxLength={30} /></label>
        </>}
        <button type="submit">{mutation.pending ? 'Đang tạo…' : 'Tạo tài khoản bệnh nhân'}</button>
      </fieldset>
      {createdNotice && <p role="status">{createdNotice}</p>}
      {validationError && <p role="alert" className="error">{validationError}</p>}
      <MutationStatus mutation={mutation} reload={onCreated} hideCreateNotice={Boolean(createdNotice)} readback={{
        path: readbackPath,
        paginated: true,
        mode: 'create',
        idField: 'user_id',
        columns: useDoctorEndpoint
          ? [['user_id', 'Mã bệnh nhân'], ['full_name', 'Họ tên'], ['phone', 'Số điện thoại']]
          : [['user_id', 'Mã tài khoản'], ['full_name', 'Họ tên'], ['phone', 'Số điện thoại']],
        normalize: normalizeSearchRows,
      }} />
    </form>
  </details>
}
