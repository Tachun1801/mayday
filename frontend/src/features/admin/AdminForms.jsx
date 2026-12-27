import { useId, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { RolePicker } from '../../shared/ui/CatalogPickers.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { useResource } from '../../shared/use-resource.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { useBranchTopology } from './use-branch-topology.js'

export function StaffCreateForm({ reload, recovery, topology = null }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const [selectedDept, setSelectedDept] = useState('')
  const [selectedRoom, setSelectedRoom] = useState('')
  const mutation = useMutation('/admin/staff', 'POST', (data) => {
    setSelectedDept('')
    setSelectedRoom('')
    return reload?.(data)
  }, { recovery, kind: 'create' })
  const fetchedTopology = useBranchTopology(topology ? null : session?.user?.branch_id)
  const { departments, rooms } = topology || fetchedTopology
  const availableRooms = selectedDept
    ? rooms.filter((room) => String(room.department_id) === String(selectedDept))
    : []

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const username = String(form.get('username') || '').trim()
    const fullName = String(form.get('full_name') || '').trim()
    const phone = String(form.get('phone') || '').trim()
    const roleId = String(form.get('role_id') || '').trim()
    const password = String(form.get('password') || '')
    if (!username) { setError('Vui lòng nhập tên đăng nhập cho nhân viên.'); return }
    if (!fullName) { setError('Vui lòng nhập họ tên nhân viên.'); return }
    if (!/^[0-9]{10}$/.test(phone)) { setError('Số điện thoại phải gồm đúng 10 chữ số.'); return }
    if (!roleId) { setError('Vui lòng chọn vai trò cho nhân viên.'); return }
    const bytes = new TextEncoder().encode(password).length
    if (password.includes('\0') || !password.trim() || bytes < 6 || bytes > 72) {
      setError('Mật khẩu phải từ 6 đến 72 ký tự hợp lệ, có ký tự khác khoảng trắng và không chứa ký tự rỗng.')
      return
    }
    const departmentId = String(form.get('department_id') || '').trim()
    const roomId = String(form.get('room_id') || '').trim()
    if (roomId && !departmentId) {
      setError('Cần chọn khoa công tác trước khi gắn phòng khám cho nhân viên.')
      return
    }
    setError('')
    const payload = { username, password, full_name: fullName, phone, role_id: roleId }
    if (departmentId) payload.department_id = departmentId
    if (roomId) payload.room_id = roomId
    mutation.save(payload)
  }
  const readback = {
    path: '/admin/accounts',
    paginated: true,
    mode: 'create',
    idField: 'account_id',
    columns: [['account_id', 'Mã tài khoản'], ['username', 'Tên đăng nhập'], ['full_name', 'Họ tên']],
  }
  return <details><summary>Tạo tài khoản nhân viên</summary><form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending} aria-describedby={error ? `${id}-error` : undefined} noValidate>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Nhân viên cùng chi nhánh</legend>
      <label htmlFor={`${id}-username`}>Tên đăng nhập<input id={`${id}-username`} name="username" required maxLength={100} autoComplete="off" /></label>
      <label htmlFor={`${id}-password`}>Mật khẩu ban đầu (tối thiểu 6 ký tự)<input id={`${id}-password`} name="password" type="password" required minLength={6} maxLength={72} autoComplete="new-password" /></label>
      <label htmlFor={`${id}-name`}>Họ tên<input id={`${id}-name`} name="full_name" required maxLength={150} autoComplete="off" /></label>
      <label htmlFor={`${id}-phone`}>Số điện thoại<input id={`${id}-phone`} name="phone" required pattern="[0-9]{10}" maxLength={10} inputMode="numeric" /></label>
      <RolePicker id={`${id}-role`} name="role_id" staffOnly />
      <label htmlFor={`${id}-dept`}>Khoa công tác (tùy chọn)
        <select id={`${id}-dept`} name="department_id" value={selectedDept} onChange={(e) => { setSelectedDept(e.target.value); setSelectedRoom('') }}>
          <option value="">Chưa phân công khoa</option>
          {departments.map((dept) => <option key={dept.id} value={dept.id}>#{dept.id} · {dept.name}</option>)}
        </select>
      </label>
      <label htmlFor={`${id}-room`}>Phòng khám trực thuộc khoa (tùy chọn)
        <select id={`${id}-room`} name="room_id" value={selectedRoom} disabled={!selectedDept} onChange={(e) => setSelectedRoom(e.target.value)}>
          <option value="">{selectedDept ? 'Chưa phân công phòng khám' : 'Chọn khoa trước để chọn phòng'}</option>
          {availableRooms.map((room) => <option key={room.id} value={room.id}>#{room.id} · {room.name}</option>)}
        </select>
      </label>
      <button type="submit">Tạo nhân viên</button>
    </fieldset>{error && <p id={`${id}-error`} role="alert" className="error">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form></details>
}

export function StaffAssignForm({ account, reload, topology = null }) {
  const { session } = useSession()
  const id = useId()
  const canWrite = hasAllowedAction(session?.user, 'accounts.write')
  const [selectedDept, setSelectedDept] = useState(account?.department_id != null ? String(account.department_id) : '')
  const [selectedRoom, setSelectedRoom] = useState(account?.room_id != null ? String(account.room_id) : '')
  const [error, setError] = useState('')
  const fetchedTopology = useBranchTopology(topology ? null : account?.branch_id)
  const { departments, rooms } = topology || fetchedTopology
  const mutation = useMutation(
    `/admin/users/${encodeURIComponent(account?.account_id || '')}/assign`,
    'PUT',
    reload,
    { kind: 'update' },
  )
  if (!canWrite || !account?.branch_id || account.branch_id !== session?.user?.branch_id) return null
  const availableRooms = selectedDept
    ? rooms.filter((room) => String(room.department_id) === String(selectedDept))
    : []

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const nextDept = String(form.get('department_id') || '').trim() || null
    const nextRoom = nextDept ? (String(form.get('room_id') || '').trim() || null) : null
    if (nextRoom && !nextDept) {
      setError('Phòng khám bắt buộc phải đi kèm khoa công tác.')
      return
    }
    const currDept = account.department_id != null ? String(account.department_id) : null
    const currRoom = account.room_id != null ? String(account.room_id) : null
    if (nextDept === currDept && nextRoom === currRoom) {
      setError('Phân công Khoa / Phòng chưa có thay đổi để lưu.')
      return
    }
    setError('')
    mutation.save({ department_id: nextDept, room_id: nextRoom })
  }

  return (
    <form onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Phân công công tác Khoa / Phòng</legend>
        <p>
          Hiện tại: <strong>{account.department_name || (account.department_id ? `Khoa #${account.department_id}` : 'Chưa gắn khoa')}</strong>
          {' · '}
          <strong>{account.room_name || (account.room_id ? `Phòng #${account.room_id}` : 'Chưa gắn phòng')}</strong>
        </p>
        <label htmlFor={`${id}-dept`}>Khoa công tác
          <select
            id={`${id}-dept`}
            name="department_id"
            value={selectedDept}
            onChange={(e) => { setSelectedDept(e.target.value); setSelectedRoom('') }}
          >
            <option value="">Bỏ phân công khoa &amp; phòng</option>
            {selectedDept && !departments.some((d) => String(d.id) === selectedDept) && (
              <option value={selectedDept}>#{selectedDept} · {account.department_name || 'Khoa hiện tại'}</option>
            )}
            {departments.map((dept) => <option key={dept.id} value={dept.id}>#{dept.id} · {dept.name}</option>)}
          </select>
        </label>
        <label htmlFor={`${id}-room`}>Phòng khám trực thuộc khoa
          <select
            id={`${id}-room`}
            name="room_id"
            value={selectedRoom}
            disabled={!selectedDept}
            onChange={(e) => setSelectedRoom(e.target.value)}
          >
            <option value="">{selectedDept ? 'Không gắn phòng khám cố định' : 'Chọn khoa trước'}</option>
            {selectedRoom && !availableRooms.some((r) => String(r.id) === selectedRoom) && (
              <option value={selectedRoom}>#{selectedRoom} · {account.room_name || 'Phòng hiện tại'}</option>
            )}
            {availableRooms.map((room) => <option key={room.id} value={room.id}>#{room.id} · {room.name}</option>)}
          </select>
        </label>
        <button type="submit">{mutation.pending ? 'Đang lưu phân công…' : 'Lưu phân công'}</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: '/admin/accounts',
        paginated: true,
        mode: 'update',
        idField: 'account_id',
        columns: [['account_id', 'Mã tài khoản'], ['full_name', 'Họ tên'], ['department_name', 'Khoa'], ['room_name', 'Phòng']],
      }} />
    </form>
  )
}
export function AccountEditor({ account, reload }) {
  const { session } = useSession()
  const [baseline, setBaseline] = useState(null)
  const current = baseline || account
  const id = useId(), mutation = useMutation(`/admin/accounts/${encodeURIComponent(account.account_id)}`, 'PATCH', (data) => {
    setBaseline(null)
    return reload?.(data)
  }, { kind: 'update' })
  const self = account.account_id === session?.user.account_id
  const canAccountsWrite = hasAllowedAction(session?.user, 'accounts.write')
  const [error, setError] = useState('')
  if (!canAccountsWrite) return <p>Tài khoản của bạn chỉ có quyền xem thông tin nhân sự.</p>
  if (!account.branch_id || account.branch_id !== session?.user.branch_id) return <p>Chỉ được cập nhật nhân viên cùng chi nhánh.</p>
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget), data = {}
    const name = String(form.get('full_name') || '').trim()
    if (name !== current.full_name) data.full_name = name
    if (form.get('gender') !== 'keep') data.gender = form.get('gender') || null
    if (!self) {
      if (form.get('role_id') !== current.role_id) data.role_id = form.get('role_id')
      if ((form.get('active') === 'true') !== current.is_active) data.is_active = form.get('active') === 'true'
    }
    if (!Object.keys(data).length) { setError('Chưa có thay đổi để lưu.'); return }
    setError(''); mutation.save(data)
  }
  const readback = {
    path: '/admin/accounts',
    paginated: true,
    mode: 'update',
    idField: 'account_id',
    columns: [['account_id', 'Mã tài khoản'], ['username', 'Tên đăng nhập'], ['full_name', 'Họ tên']],
    findTarget: (data) => data?.items?.find((row) => String(row.account_id) === String(account.account_id)) || null,
    apply: (found) => {
      setBaseline(found)
      reload?.()
    },
  }
  return <>
    <form key={JSON.stringify(current)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Cập nhật nhân viên {account.account_id}</legend>
      <label htmlFor={`${id}-name`}>Họ tên<input id={`${id}-name`} name="full_name" required maxLength={150} defaultValue={current.full_name} /></label>
      <label htmlFor={`${id}-gender`}>Giới tính<select id={`${id}-gender`} name="gender" defaultValue="keep"><option value="keep">Giữ nguyên</option><option value="">Xóa thông tin giới tính</option><option value="Nam">Nam</option><option value="Nu">Nữ</option></select></label>
      {!self && <><RolePicker id={`${id}-role`} name="role_id" defaultValue={current.role_id} staffOnly />
        <label htmlFor={`${id}-active`}>Trạng thái<select id={`${id}-active`} name="active" defaultValue={String(current.is_active)}><option value="true">Hoạt động</option><option value="false">Khóa tài khoản</option></select></label></>}
      {self && <p>Không được tự đổi vai trò hoặc khóa tài khoản của chính mình.</p>}<button type="submit">Lưu thay đổi</button>
    </fieldset>{error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form>
  {!self && hasAllowedAction(session?.user, 'accounts.write') && (
    <ConfirmDeleteButton
      path={`/admin/users/${encodeURIComponent(account.account_id)}`}
      label="Xóa tài khoản"
      confirmLabel={`Xác nhận xóa tài khoản #${account.account_id} (chỉ xóa được khi chưa từng đăng nhập và chưa phát sinh hồ sơ/phiên khám; nếu không hãy Khóa tài khoản)?`}
      onDeleted={reload}
    />
  )}</>
}
export function RoleCreateForm({ reload, recovery }) {
  const id = useId(), mutation = useMutation('/admin/roles', 'POST', reload, { recovery, kind: 'create' })
  function submit(event) { event.preventDefault(); const form = new FormData(event.currentTarget); mutation.save({ ten_vai_tro: form.get('name'), ten_hien_thi: form.get('label'), mo_ta_vai_tro: form.get('description') || null }) }
  const readback = {
    path: '/admin/roles',
    paginated: true,
    mode: 'create',
    idField: 'ma_vai_tro',
    columns: [['ma_vai_tro', 'Mã vai trò'], ['ten_vai_tro', 'Tên vai trò'], ['ten_hien_thi', 'Tên hiển thị']],
  }
  return <details><summary>Tạo vai trò</summary><form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Vai trò mới chưa được cấp quyền</legend>
      <label htmlFor={`${id}-name`}>Tên vai trò<input id={`${id}-name`} name="name" required maxLength={50} /></label>
      <label htmlFor={`${id}-label`}>Tên hiển thị<input id={`${id}-label`} name="label" required maxLength={100} /></label>
      <label htmlFor={`${id}-description`}>Mô tả<textarea id={`${id}-description`} name="description" maxLength={8000} /></label><button type="submit">Tạo vai trò</button>
    </fieldset><MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form></details>
}
export function RolePermissionEditor({ roleId }) {
  const state = useResource(`/admin/roles/${encodeURIComponent(roleId)}/permissions`)
  const { session } = useSession()
  if (state.loading || state.error) return <ResourceState {...state} />
  if (!Array.isArray(state.data?.items)) return <p role="alert">Phản hồi quyền chưa hợp lệ.</p>
  return <PermissionForm roleId={roleId} items={state.data.items} reload={state.refetch} ownRole={roleId === session?.user.role_id} />
}

function parseTtlDays(secondsVal, textVal, fallbackDays) {
  const sec = Number(secondsVal)
  if (Number.isFinite(sec) && sec > 0) {
    if (sec < 86400) return { days: '', isSubDay: true }
    return { days: Math.min(365, Math.max(1, Math.round(sec / 86400))), isSubDay: false }
  }
  const matched = typeof textVal === 'string' ? textVal.match(/(\d+)\s*day/i) : null
  if (matched) {
    return { days: Math.min(365, Math.max(1, Number(matched[1]))), isSubDay: false }
  }
  if (typeof textVal === 'string' && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(textVal.trim())) {
    return { days: '', isSubDay: true }
  }
  return { days: fallbackDays, isSubDay: false }
}

export function RoleSessionPolicyForm({ role, reload }) {
  const { session } = useSession()
  const id = useId()
  const roleId = String(role?.ma_vai_tro || '')
  const ownRole = Boolean(roleId && roleId === String(session?.user?.role_id || ''))
  const canWrite = !ownRole && hasAllowedAction(session?.user, 'permissions.write')
  const [error, setError] = useState('')
  const mutation = useMutation(
    `/admin/roles/${encodeURIComponent(roleId)}/session-policy`,
    'PATCH',
    reload,
    { kind: 'update' },
  )

  const refreshParsed = parseTtlDays(role?.refresh_ttl_seconds, role?.thoi_han_refresh_token, 14)
  const absoluteParsed = parseTtlDays(role?.absolute_ttl_seconds, role?.han_tuyet_doi_phien, 30)
  const defaultRefreshDays = refreshParsed.days
  const defaultAbsoluteDays = absoluteParsed.days
  const hasSubDayTtl = refreshParsed.isSubDay || absoluteParsed.isSubDay
  const [unit, setUnit] = useState(() => (hasSubDayTtl ? 'hours' : 'days'))

  if (!roleId) return null

  if (ownRole) {
    return (
      <p style={{ fontSize: '0.84rem', color: 'var(--dm-text-muted)' }}>
        Chính sách thời hạn phiên hiện tại: Refresh <strong>{role?.thoi_han_refresh_token || `${defaultRefreshDays} days`}</strong> · Hạn tuyệt đối <strong>{role?.han_tuyet_doi_phien || `${defaultAbsoluteDays} days`}</strong>. Không được sửa thời hạn phiên của vai trò đang sử dụng.
      </p>
    )
  }

  if (!canWrite) {
    return (
      <p style={{ fontSize: '0.84rem', color: 'var(--dm-text-muted)' }}>
        Chính sách thời hạn phiên: Refresh <strong>{role?.thoi_han_refresh_token || `${defaultRefreshDays} days`}</strong> · Hạn tuyệt đối <strong>{role?.han_tuyet_doi_phien || `${defaultAbsoluteDays} days`}</strong>.
      </p>
    )
  }

  const defaultRefreshHours = role?.refresh_ttl_seconds ? Math.max(1, Math.round(Number(role.refresh_ttl_seconds) / 3600)) : ''
  const defaultAbsoluteHours = role?.absolute_ttl_seconds ? Math.max(1, Math.round(Number(role.absolute_ttl_seconds) / 3600)) : ''

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (unit === 'hours') {
      const refreshRaw = Number(form.get('refresh_ttl_hours'))
      const absoluteRaw = Number(form.get('absolute_ttl_hours'))
      if (
        !Number.isInteger(refreshRaw)
        || !Number.isInteger(absoluteRaw)
        || refreshRaw < 1
        || absoluteRaw < refreshRaw
        || absoluteRaw > 8760
      ) {
        setError('Thời hạn theo giờ cần là số nguyên hợp lệ: 1 ≤ Refresh TTL ≤ Hạn tuyệt đối ≤ 8760 giờ.')
        return
      }
      setError('')
      mutation.save({
        refresh_ttl_hours: refreshRaw,
        absolute_ttl_hours: absoluteRaw,
      })
      return
    }
    const refreshRaw = Number(form.get('refresh_ttl_days'))
    const absoluteRaw = Number(form.get('absolute_ttl_days'))
    if (
      !Number.isInteger(refreshRaw)
      || !Number.isInteger(absoluteRaw)
      || refreshRaw < 1
      || absoluteRaw < refreshRaw
      || absoluteRaw > 365
    ) {
      setError('Thời hạn cần là số nguyên ngày hợp lệ: 1 ≤ Refresh TTL ≤ Hạn tuyệt đối ≤ 365 ngày.')
      return
    }
    setError('')
    mutation.save({
      refresh_ttl_days: refreshRaw,
      absolute_ttl_days: absoluteRaw,
    })
  }

  return (
    <form
      key={`ttl:${roleId}:${unit}:${defaultRefreshDays}:${defaultAbsoluteDays}`}
      onSubmit={submit}
      className="intake-form"
      aria-busy={mutation.pending}
    >
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Chính sách thời hạn phiên đăng nhập (TTL)</legend>
        {hasSubDayTtl && (
          <p className="field-hint" style={{ marginTop: 0 }}>
            Cấu hình hiện tại dưới 1 ngày: Refresh <strong>{role?.thoi_han_refresh_token || '—'}</strong> · Hạn tuyệt đối <strong>{role?.han_tuyet_doi_phien || '—'}</strong>.
          </p>
        )}
        <label htmlFor={`${id}-ttl-unit`}>Đơn vị cấu hình
          <select id={`${id}-ttl-unit`} value={unit} onChange={(e) => { setUnit(e.target.value); setError('') }}>
            <option value="days">Theo ngày (1–365 ngày)</option>
            <option value="hours">Theo giờ (1–8760 giờ)</option>
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.65rem' }}>
          {unit === 'hours' ? (
            <>
              <label htmlFor={`${id}-refresh-ttl`}>Thời hạn Refresh Token (giờ)
                <input
                  id={`${id}-refresh-ttl`}
                  name="refresh_ttl_hours"
                  type="number"
                  min={1}
                  max={8760}
                  required
                  defaultValue={defaultRefreshHours}
                />
              </label>
              <label htmlFor={`${id}-absolute-ttl`}>Hạn tuyệt đối phiên (giờ)
                <input
                  id={`${id}-absolute-ttl`}
                  name="absolute_ttl_hours"
                  type="number"
                  min={1}
                  max={8760}
                  required
                  defaultValue={defaultAbsoluteHours}
                />
              </label>
            </>
          ) : (
            <>
              <label htmlFor={`${id}-refresh-ttl`}>Thời hạn Refresh Token (ngày)
                <input
                  id={`${id}-refresh-ttl`}
                  name="refresh_ttl_days"
                  type="number"
                  min={1}
                  max={365}
                  required
                  placeholder={refreshParsed.isSubDay ? (role?.thoi_han_refresh_token || '< 1 ngày') : undefined}
                  defaultValue={defaultRefreshDays}
                />
              </label>
              <label htmlFor={`${id}-absolute-ttl`}>Hạn tuyệt đối phiên (ngày)
                <input
                  id={`${id}-absolute-ttl`}
                  name="absolute_ttl_days"
                  type="number"
                  min={1}
                  max={365}
                  required
                  placeholder={absoluteParsed.isSubDay ? (role?.han_tuyet_doi_phien || '< 1 ngày') : undefined}
                  defaultValue={defaultAbsoluteDays}
                />
              </label>
            </>
          )}
        </div>
        <button type="submit">{mutation.pending ? 'Đang cập nhật…' : 'Lưu thời hạn phiên'}</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus
        mutation={mutation}
        reload={reload}
        readback={{
          path: '/admin/roles',
          paginated: true,
          mode: 'update',
          idField: 'ma_vai_tro',
          columns: [
            ['ma_vai_tro', 'Mã vai trò'],
            ['ten_hien_thi', 'Tên hiển thị'],
            ['thoi_han_refresh_token', 'Refresh TTL'],
            ['han_tuyet_doi_phien', 'Hạn tuyệt đối'],
          ],
        }}
      />
    </form>
  )
}
function PermissionForm({ roleId, items, reload, ownRole }) {
  const { session } = useSession()
  const rolePermissionsPath = `/admin/roles/${encodeURIComponent(roleId)}/permissions`
  const id = useId()
  const mutation = useMutation(rolePermissionsPath, 'PUT', reload, { kind: 'update' })
  const canReadCatalog = hasAllowedAction(session?.user, 'permissions.read')
  const catalogState = useResource('/permissions', { enabled: canReadCatalog && !ownRole })
  const rawCatalog = Array.isArray(catalogState.data)
    ? catalogState.data
    : (Array.isArray(catalogState.data?.items) ? catalogState.data.items : [])
  const permMap = new Map()
  for (const perm of rawCatalog) {
    const pId = String(perm.id ?? perm.ma_quyen_han ?? '')
    if (pId) permMap.set(pId, { ma_quyen_han: pId, ten_quyen_han: perm.name ?? perm.ten_quyen_han ?? pId })
  }
  for (const item of items) {
    const pId = String(item.ma_quyen_han ?? '')
    if (pId && !permMap.has(pId)) permMap.set(pId, { ma_quyen_han: pId, ten_quyen_han: item.ten_quyen_han ?? pId })
  }
  const allPermissions = [...permMap.values()]
  const itemsKey = items.map((item) => String(item.ma_quyen_han)).join(',')
  const [selectedState, setSelectedState] = useState({ key: '', ids: [] })
  const initialIds = items.map((item) => String(item.ma_quyen_han))
  const selectedIds = selectedState.key === itemsKey ? selectedState.ids : initialIds
  const canWrite = !ownRole && hasAllowedAction(session?.user, 'permissions.write')

  function togglePerm(permId) {
    const key = String(permId)
    setSelectedState(() => ({
      key: itemsKey,
      ids: selectedIds.includes(key) ? selectedIds.filter((item) => item !== key) : [...selectedIds, key],
    }))
  }

  function submit(event) {
    event.preventDefault()
    if (allPermissions.length > 0 && !catalogState.error) {
      mutation.save({ permission_ids: selectedIds })
      return
    }
    const ids = String(new FormData(event.currentTarget).get('ids') || '').trim()
    mutation.save({ permission_ids: ids ? ids.split(/[\s,]+/) : [] })
  }

  return <>
    <p>Quyền hiện có ({items.length}): {items.length ? items.map((item) => item.ten_quyen_han).join(', ') : 'Chưa có quyền'}</p>
    {canWrite && items.length > 0 && <ul className="card-list">
      {items.map((item) => <li key={item.ma_quyen_han}>
        <span>#{item.ma_quyen_han} · {item.ten_quyen_han}</span>
        <ConfirmDeleteButton
          path={`/role_permissions/${encodeURIComponent(roleId)}/${encodeURIComponent(item.ma_quyen_han)}`}
          label={`Gỡ quyền ${item.ten_quyen_han}`}
          confirmLabel={`Xác nhận gỡ quyền ${item.ten_quyen_han} khỏi vai trò #${roleId}?`}
          onDeleted={reload}
        />
      </li>)}
    </ul>}
    {ownRole ? <p>Không được sửa phân quyền của vai trò đang sử dụng.</p> : (
      canWrite && (
        <form key={itemsKey} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
          <fieldset disabled={mutation.pending || mutation.requiresReadback}>
            <legend>Cập nhật tập quyền cho vai trò #{roleId}</legend>
            {catalogState.loading && allPermissions.length === 0 ? (
              <p role="status">Đang tải danh mục quyền hạn…</p>
            ) : allPermissions.length > 0 && !catalogState.error ? (
              <div className="lab-checkbox-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.45rem' }}>
                {allPermissions.map((perm) => {
                  const pId = String(perm.ma_quyen_han)
                  const checked = selectedIds.includes(pId)
                  return (
                    <label key={pId} htmlFor={`${id}-perm-${pId}`}>
                      <input id={`${id}-perm-${pId}`} type="checkbox" checked={checked} onChange={() => togglePerm(pId)} />
                      {' '}#{pId} · {perm.ten_quyen_han}
                    </label>
                  )
                })}
              </div>
            ) : (
              <label htmlFor={id}>Mã quyền, cách nhau bởi dấu phẩy
                <input id={id} name="ids" defaultValue={items.map((item) => item.ma_quyen_han).join(', ')} maxLength={20000} />
              </label>
            )}
            <p style={{ margin: '0.35rem 0 0' }}>Bỏ chọn tất cả sẽ gỡ toàn bộ quyền của vai trò này.</p>
            <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu tập quyền'}</button>
          </fieldset>
          <MutationStatus
            mutation={mutation}
            reload={reload}
            readback={{
              path: rolePermissionsPath,
              mode: 'update',
              idField: 'ma_quyen_han',
              columns: [['ma_quyen_han', 'Mã quyền'], ['ten_quyen_han', 'Tên quyền']],
              requireItemsArray: true,
              allowEmptyConfirm: true,
            }}
          />
        </form>
      )
    )}
  </>
}
