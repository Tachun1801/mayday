import { DataTable, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useMutation } from '../../shared/use-mutation.js'
import { useResource } from '../../shared/use-resource.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useId, useState } from 'react'
import { CatalogForm } from '../catalogs/CatalogForm.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction, isDoctorRole, isNurseRole } from '../auth/session.js'

const normalizeBranchList = (rows) => (Array.isArray(rows) ? { items: rows, total: rows.length } : rows)

export function FacilityDeleteAction({ kind, id, label, onDeleted }) {
  const { session } = useSession()
  if (!id || isDoctorRole(session?.user) || isNurseRole(session?.user) || !hasAllowedAction(session?.user, 'accounts.write')) return null
  return <ConfirmDeleteButton
    path={`/${kind}/${encodeURIComponent(id)}`}
    label={`Xóa ${label}`}
    confirmLabel={`Xác nhận xóa ${label} #${id} (sẽ bị chặn nếu còn dữ liệu phụ thuộc)?`}
    onDeleted={onDeleted}
  />
}

export function BranchCreateForm({ reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const mutation = useMutation('/branches', 'POST', reload, { recovery, kind: 'create' })
  if (isDoctorRole(session?.user) || isNurseRole(session?.user) || !hasAllowedAction(session?.user, 'accounts.write')) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutation.save({
      name: String(form.get('name') || '').trim(),
      address: String(form.get('address') || '').trim(),
      phone: String(form.get('phone') || '').trim(),
    })
  }
  const readback = {
    path: '/branches',
    mode: 'create',
    idField: 'id',
    columns: [['id', 'Mã'], ['name', 'Chi nhánh'], ['address', 'Địa chỉ']],
    normalize: normalizeBranchList,
  }
  return <details><summary>Thêm chi nhánh mới</summary>
    <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Tạo chi nhánh mới</legend>
        <label htmlFor={`${id}-name`}>Tên chi nhánh<input id={`${id}-name`} name="name" required maxLength={150} /></label>
        <label htmlFor={`${id}-address`}>Địa chỉ<input id={`${id}-address`} name="address" required maxLength={8000} /></label>
        <label htmlFor={`${id}-phone`}>Điện thoại<input id={`${id}-phone`} name="phone" required maxLength={20} /></label>
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Tạo chi nhánh'}</button>
      </fieldset>
      <MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}

function AdminBranchEditor({ branch, reload }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const mutation = useMutation(`/branches/${encodeURIComponent(branch.id)}`, 'PUT', reload, { kind: 'update' })
  if (!hasAllowedAction(session?.user, 'accounts.write')) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const next = {
      name: String(form.get('name') || '').trim(),
      address: String(form.get('address') || '').trim(),
      phone: String(form.get('phone') || '').trim(),
      is_active: form.get('is_active') === 'true',
    }
    const patch = {}
    if (next.name !== (branch.name || '')) patch.name = next.name
    if (next.address !== (branch.address || '')) patch.address = next.address
    if (next.phone !== (branch.phone || '')) patch.phone = next.phone
    if (next.is_active !== Boolean(branch.is_active)) patch.is_active = next.is_active
    if (!Object.keys(patch).length) {
      setError('Chưa có thay đổi để lưu.')
      return
    }
    setError('')
    mutation.save(patch)
  }
  return <form key={JSON.stringify(branch)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật chi nhánh #{branch.id}</legend>
        <label htmlFor={`${id}-name`}>Tên chi nhánh<input id={`${id}-name`} name="name" required maxLength={150} defaultValue={branch.name || ''} /></label>
        <label htmlFor={`${id}-address`}>Địa chỉ<input id={`${id}-address`} name="address" required maxLength={8000} defaultValue={branch.address || ''} /></label>
        <label htmlFor={`${id}-phone`}>Điện thoại<input id={`${id}-phone`} name="phone" required={branch.phone != null} maxLength={20} defaultValue={branch.phone || ''} /></label>
        <label htmlFor={`${id}-active`}>Trạng thái hoạt động
          <select id={`${id}-active`} name="is_active" defaultValue={String(Boolean(branch.is_active))}>
            <option value="true">Hoạt động</option>
            <option value="false">Ngừng hoạt động</option>
          </select>
        </label>
        <button type="submit">Lưu thay đổi</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: `/branches/${encodeURIComponent(branch.id)}`,
        mode: 'update',
        expectedIdField: 'id',
        expectedId: String(branch.id),
        fields: [['id', 'Mã'], ['name', 'Tên chi nhánh'], ['address', 'Địa chỉ'], ['phone', 'Điện thoại'], ['is_active', 'Hoạt động']],
        apply: () => reload?.(),
      }} />
    </form>
}

function AdminBranchesSection({ refreshKey, reload }) {
  const state = useResource('/branches', { refreshKey })
  const items = Array.isArray(state.data) ? state.data : []
  return <section aria-label="Chi nhánh toàn hệ thống">
    <h2>Chi nhánh</h2>
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      <DataTable
        title="Chi nhánh"
        items={items}
        idField="id"
        columns={[
          ['id', 'Mã'], ['name', 'Chi nhánh'], ['address', 'Địa chỉ'], ['phone', 'Điện thoại'], ['is_active', 'Hoạt động'],
        ]}
        renderDetails={(branch) => <>
          <AdminBranchEditor branch={branch} reload={reload} />
          <FacilityDeleteAction kind="branches" id={branch.id} label="chi nhánh" onDeleted={reload} />
        </>}
      />
    )}
  </section>
}

function AdminDepartmentsSection({ refreshKey, branchesRefreshKey = 0, reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const [branchFilter, setBranchFilter] = useState('')
  const canWrite = hasAllowedAction(session?.user, 'accounts.write')
  const branchesState = useResource('/branches', { refreshKey: branchesRefreshKey })
  const branches = Array.isArray(branchesState.data) ? branchesState.data : []
  const queryPath = branchFilter ? `/departments?branch_id=${encodeURIComponent(branchFilter)}` : '/departments'
  const state = useResource(queryPath, { refreshKey })
  const createMutation = useMutation('/departments', 'POST', reload, { recovery, kind: 'create' })
  const items = Array.isArray(state.data) ? state.data : []

  function submitCreate(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      name: String(form.get('name') || '').trim(),
      branch_id: String(form.get('branch_id') || '').trim(),
    }
    const departmentType = String(form.get('department_type') || '').trim()
    const description = String(form.get('description') || '').trim()
    if (departmentType) payload.department_type = departmentType
    if (description) payload.description = description
    createMutation.save(payload)
  }

  return <section aria-label="Khoa chuyên môn toàn hệ thống">
    <h2>Khoa chuyên môn</h2>
    <div className="filters">
      <label htmlFor={`${id}-filter`}>Lọc theo chi nhánh
        {branches.length > 0 ? (
          <select id={`${id}-filter`} value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
            <option value="">Toàn hệ thống</option>
            {branches.map((b) => <option key={b.id} value={String(b.id)}>#{b.id} · {b.name}</option>)}
          </select>
        ) : (
          <input id={`${id}-filter`} inputMode="numeric" pattern="[1-9][0-9]*" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value.replace(/[^0-9]/g, ''))} placeholder="VD: 1" />
        )}
      </label>
    </div>
    {canWrite && <details><summary>Thêm khoa chuyên môn đa chi nhánh</summary>
      <form key={createMutation.recovery.generation} onSubmit={submitCreate} className="intake-form" aria-busy={createMutation.pending}>
        <fieldset disabled={createMutation.pending || createMutation.requiresReadback}>
          <legend>Tạo khoa chuyên môn mới</legend>
          <label htmlFor={`${id}-name`}>Tên khoa chuyên môn<input id={`${id}-name`} name="name" required maxLength={150} /></label>
          <label htmlFor={`${id}-branch`}>Chi nhánh
            {branches.length > 0 ? (
              <select id={`${id}-branch`} name="branch_id" required defaultValue="">
                <option value="" disabled>-- Chọn chi nhánh --</option>
                {branches.map((b) => <option key={b.id} value={String(b.id)}>#{b.id} · {b.name}</option>)}
              </select>
            ) : (
              <input id={`${id}-branch`} name="branch_id" required inputMode="numeric" pattern="[1-9][0-9]*" />
            )}
          </label>
          <label htmlFor={`${id}-type`}>Loại khoa (mặc định: Chuyên khoa)<input id={`${id}-type`} name="department_type" maxLength={50} placeholder="Chuyên khoa" /></label>
          <label htmlFor={`${id}-desc`}>Mô tả<textarea id={`${id}-desc`} name="description" maxLength={8000} /></label>
          <button type="submit">{createMutation.pending ? 'Đang lưu…' : 'Tạo khoa chuyên môn'}</button>
        </fieldset>
        <MutationStatus mutation={createMutation} reload={reload} readback={{
          path: '/departments',
          mode: 'create',
          idField: 'id',
          columns: [['id', 'Mã'], ['name', 'Khoa chuyên môn'], ['branch_id', 'Mã chi nhánh']],
          normalize: normalizeBranchList,
        }} />
      </form>
    </details>}
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      <DataTable
        title="Khoa chuyên môn"
        items={items}
        idField="id"
        columns={[
          ['id', 'Mã'], ['name', 'Khoa chuyên môn'], ['department_type', 'Loại'], ['branch_id', 'Mã chi nhánh'], ['description', 'Mô tả'],
        ]}
        renderDetails={(dept) => <>
          <AdminDepartmentEditor dept={dept} reload={reload} />
          <FacilityDeleteAction kind="departments" id={dept.id} label="khoa chuyên môn" onDeleted={reload} />
        </>}
      />
    )}
  </section>
}

function AdminDepartmentEditor({ dept, reload }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const mutation = useMutation(`/departments/${encodeURIComponent(dept.id)}`, 'PUT', reload, { kind: 'update' })
  if (!hasAllowedAction(session?.user, 'accounts.write')) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const patch = {}
    const name = String(form.get('name') || '').trim()
    const departmentType = String(form.get('department_type') || '').trim()
    const description = String(form.get('description') || '').trim()
    if (name !== (dept.name || '')) patch.name = name
    if (departmentType && departmentType !== (dept.department_type || '')) patch.department_type = departmentType
    if ((description || null) !== (dept.description ?? null)) patch.description = description || null
    if (!Object.keys(patch).length) { setError('Chưa có thay đổi để lưu.'); return }
    setError('')
    mutation.save(patch)
  }
  return <form key={JSON.stringify(dept)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật khoa chuyên môn #{dept.id}</legend>
        <label htmlFor={`${id}-name`}>Tên khoa chuyên môn<input id={`${id}-name`} name="name" required maxLength={150} defaultValue={dept.name || ''} /></label>
        <label htmlFor={`${id}-type`}>Loại khoa<input id={`${id}-type`} name="department_type" required maxLength={50} defaultValue={dept.department_type || ''} /></label>
        <label htmlFor={`${id}-desc`}>Mô tả<textarea id={`${id}-desc`} name="description" maxLength={8000} defaultValue={dept.description || ''} /></label>
        <button type="submit">Lưu thay đổi</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: `/departments/${encodeURIComponent(dept.id)}`,
        mode: 'update',
        expectedIdField: 'id',
        expectedId: String(dept.id),
        fields: [['id', 'Mã'], ['name', 'Khoa chuyên môn'], ['department_type', 'Loại'], ['branch_id', 'Mã chi nhánh']],
        apply: () => reload?.(),
      }} />
    </form>
}

function AdminRoomEditor({ room, departments = [], reload }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const mutation = useMutation(`/rooms/${encodeURIComponent(room.id)}`, 'PUT', reload, { kind: 'update' })
  if (!hasAllowedAction(session?.user, 'accounts.write')) return null
  const branchDepts = departments.filter((dept) => String(dept.branch_id) === String(room.branch_id))
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const deptRaw = String(form.get('department_id') || '').trim()
    const nextDept = deptRaw || null
    const currDept = room.department_id != null ? String(room.department_id) : null
    const patch = {}
    if (name !== (room.name || '')) patch.name = name
    if (nextDept !== currDept) patch.department_id = nextDept
    if (!Object.keys(patch).length) { setError('Chưa có thay đổi để lưu.'); return }
    setError('')
    mutation.save(patch)
  }
  return <form key={JSON.stringify(room)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật phòng khám #{room.id}</legend>
        <label htmlFor={`${id}-name`}>Tên phòng khám<input id={`${id}-name`} name="name" required maxLength={150} defaultValue={room.name || ''} /></label>
        <label htmlFor={`${id}-dept`}>Khoa trực thuộc
          <select id={`${id}-dept`} name="department_id" defaultValue={room.department_id != null ? String(room.department_id) : ''}>
            <option value="">Chưa gắn khoa</option>
            {branchDepts.map((dept) => <option key={dept.id} value={dept.id}>#{dept.id} · {dept.name}</option>)}
          </select>
        </label>
        <button type="submit">Lưu thay đổi</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: `/rooms/${encodeURIComponent(room.id)}`,
        mode: 'update',
        expectedIdField: 'id',
        expectedId: String(room.id),
        fields: [['id', 'Mã'], ['name', 'Phòng khám'], ['branch_id', 'Mã chi nhánh'], ['department_name', 'Khoa trực thuộc']],
        apply: () => reload?.(),
      }} />
    </form>
}

function AdminRoomsSection({ refreshKey, branchesRefreshKey = 0, departmentsRefreshKey = 0, reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const [branchFilter, setBranchFilter] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [createBranchId, setCreateBranchId] = useState('')
  const canWrite = hasAllowedAction(session?.user, 'accounts.write')
  const branchesState = useResource('/branches', { refreshKey: branchesRefreshKey })
  const branches = Array.isArray(branchesState.data) ? branchesState.data : []
  const params = new URLSearchParams()
  if (branchFilter) params.set('branch_id', branchFilter)
  if (deptFilter) params.set('department_id', deptFilter)
  const queryPath = params.toString() ? `/rooms?${params.toString()}` : '/rooms'
  const state = useResource(queryPath, { refreshKey })
  const deptsState = useResource('/departments', { refreshKey: departmentsRefreshKey })
  const allDepts = Array.isArray(deptsState.data) ? deptsState.data : []
  const filterableDepts = branchFilter ? allDepts.filter((d) => String(d.branch_id) === String(branchFilter)) : allDepts
  const createDepts = createBranchId ? allDepts.filter((d) => String(d.branch_id) === String(createBranchId)) : allDepts
  const createMutation = useMutation('/rooms', 'POST', reload, { recovery, kind: 'create' })
  const items = (Array.isArray(state.data) ? state.data : []).map((room) => ({
    ...room,
    department_label: room.department_name || (room.department_id ? `Khoa #${room.department_id}` : 'Chưa gắn khoa'),
  }))

  function submitCreate(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const departmentId = String(form.get('department_id') || '').trim()
    const payload = {
      name: String(form.get('name') || '').trim(),
      branch_id: String(form.get('branch_id') || '').trim(),
    }
    if (departmentId) payload.department_id = departmentId
    createMutation.save(payload)
  }

  return <section aria-label="Phòng khám toàn hệ thống">
    <h2>Phòng khám</h2>
    <div className="filters">
      <label htmlFor={`${id}-filter`}>Lọc theo chi nhánh
        {branches.length > 0 ? (
          <select id={`${id}-filter`} value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value); setDeptFilter('') }}>
            <option value="">Toàn hệ thống</option>
            {branches.map((b) => <option key={b.id} value={String(b.id)}>#{b.id} · {b.name}</option>)}
          </select>
        ) : (
          <input id={`${id}-filter`} inputMode="numeric" pattern="[1-9][0-9]*" value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value.replace(/[^0-9]/g, '')); setDeptFilter('') }} placeholder="VD: 1" />
        )}
      </label>
      <label htmlFor={`${id}-dept-filter`}>Lọc theo khoa trực thuộc
        <select id={`${id}-dept-filter`} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
          <option value="">Tất cả phòng khám</option>
          {filterableDepts.map((dept) => <option key={dept.id} value={dept.id}>#{dept.id} · {dept.name} (CN #{dept.branch_id})</option>)}
        </select>
      </label>
    </div>
    {canWrite && <details><summary>Thêm phòng khám đa chi nhánh</summary>
      <form key={createMutation.recovery.generation} onSubmit={submitCreate} className="intake-form" aria-busy={createMutation.pending}>
        <fieldset disabled={createMutation.pending || createMutation.requiresReadback}>
          <legend>Tạo phòng khám mới</legend>
          <label htmlFor={`${id}-name`}>Tên phòng khám<input id={`${id}-name`} name="name" required maxLength={150} /></label>
          <label htmlFor={`${id}-branch`}>Chi nhánh
            {branches.length > 0 ? (
              <select id={`${id}-branch`} name="branch_id" required value={createBranchId} onChange={(e) => setCreateBranchId(e.target.value)}>
                <option value="" disabled>-- Chọn chi nhánh --</option>
                {branches.map((b) => <option key={b.id} value={String(b.id)}>#{b.id} · {b.name}</option>)}
              </select>
            ) : (
              <input id={`${id}-branch`} name="branch_id" required inputMode="numeric" pattern="[1-9][0-9]*" value={createBranchId} onChange={(e) => setCreateBranchId(e.target.value.replace(/[^0-9]/g, ''))} />
            )}
          </label>
          <label htmlFor={`${id}-dept`}>Khoa trực thuộc (tùy chọn)
            <select id={`${id}-dept`} name="department_id" defaultValue="">
              <option value="">Chưa gắn khoa</option>
              {createDepts.map((dept) => <option key={dept.id} value={dept.id}>#{dept.id} · {dept.name} (CN #{dept.branch_id})</option>)}
            </select>
          </label>
          <button type="submit">{createMutation.pending ? 'Đang lưu…' : 'Tạo phòng khám'}</button>
        </fieldset>
        <MutationStatus mutation={createMutation} reload={reload} readback={{
          path: '/rooms',
          mode: 'create',
          idField: 'id',
          columns: [['id', 'Mã'], ['name', 'Phòng khám'], ['branch_id', 'Mã chi nhánh'], ['department_name', 'Khoa trực thuộc']],
          normalize: normalizeBranchList,
        }} />
      </form>
    </details>}
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      <DataTable
        title="Phòng khám"
        items={items}
        idField="id"
        columns={[
          ['id', 'Mã'], ['name', 'Phòng khám'], ['department_label', 'Khoa trực thuộc'], ['branch_id', 'Mã chi nhánh'],
        ]}
        renderDetails={(room) => <>
          <AdminRoomEditor room={room} departments={allDepts} reload={reload} />
          <FacilityDeleteAction kind="rooms" id={room.id} label="phòng khám" onDeleted={reload} />
        </>}
      />
    )}
  </section>
}

export function FacilitiesPage() {
  const { session } = useSession()
  const isClinicalOnly = isDoctorRole(session?.user) || isNurseRole(session?.user)
  const isAdmin = !isClinicalOnly && hasAllowedAction(session?.user, 'accounts.read')
  const canFacilityRead = hasAllowedAction(session?.user, 'facilities.read')
  const canFacilityWrite = !isClinicalOnly && hasAllowedAction(session?.user, 'facilities.write')
  const [branchesRevision, setBranchesRevision] = useState(0)
  const [departmentsRevision, setDepartmentsRevision] = useState(0)
  const [roomsRevision, setRoomsRevision] = useState(0)
  const [activeSection, setActiveSection] = useState('fac-branches')
  const recovery = useMutationRecovery('facilities')
  const branchLatch = recovery.forKey('facility:create-branch')
  const deptLatch = recovery.forKey('facility:create-department')
  const roomLatch = recovery.forKey('facility:create-room')
  const reloadBranches = () => setBranchesRevision((value) => value + 1)
  const reloadDepartments = () => setDepartmentsRevision((value) => value + 1)
  const reloadRooms = () => setRoomsRevision((value) => value + 1)
  if (!isAdmin && !canFacilityRead) {
    return (
      <section>
        <h1>Cơ sở y tế</h1>
        <p role="alert">Bạn không có quyền xem danh mục cơ sở y tế.</p>
      </section>
    )
  }
  const hasBranchRowActions = Boolean(!isClinicalOnly && (canFacilityWrite || hasAllowedAction(session?.user, 'accounts.write')))
  const hideTab = (id) => activeSection !== '__all__' && activeSection !== id
  return <section className="facilities-page"><h1>Cơ sở y tế</h1>
    {!isAdmin && !canFacilityWrite && (
      <p role="status">Chế độ tra cứu danh bạ cơ sở y tế.</p>
    )}
    <SectionJumpBar
      tabbed
      defaultSectionId="fac-branches"
      activeId={activeSection}
      onSelect={setActiveSection}
      allowToggleAll={hasBranchRowActions}
      sections={[
        { id: 'fac-branches', label: 'Chi nhánh' },
        { id: 'fac-depts', label: 'Khoa chuyên môn' },
        { id: 'fac-rooms', label: 'Phòng khám' },
      ]}
    />
    {isAdmin ? <>
      <div id="fac-branches" className="jump-section" hidden={hideTab('fac-branches')}>
        <BranchCreateForm reload={reloadBranches} recovery={branchLatch} />
        <AdminBranchesSection refreshKey={branchesRevision} reload={reloadBranches} />
      </div>
      <div id="fac-depts" className="jump-section" hidden={hideTab('fac-depts')}><AdminDepartmentsSection refreshKey={departmentsRevision} branchesRefreshKey={branchesRevision} reload={reloadDepartments} recovery={deptLatch} /></div>
      <div id="fac-rooms" className="jump-section" hidden={hideTab('fac-rooms')}><AdminRoomsSection refreshKey={roomsRevision} branchesRefreshKey={branchesRevision} departmentsRefreshKey={departmentsRevision} reload={reloadRooms} recovery={roomLatch} /></div>
    </> : <>
      <div id="fac-branches" className="jump-section" hidden={hideTab('fac-branches')}>
        <RemoteTable title="Chi nhánh" path="/facilities/branches" refreshKey={branchesRevision} idField="ma_chi_nhanh" columns={[
          ['ma_chi_nhanh', 'Mã'], ['ten_chi_nhanh', 'Chi nhánh'], ['dia_chi', 'Địa chỉ'], ['so_dien_thoai', 'Điện thoại'],
        ]} renderDetails={canFacilityWrite ? ((initial) => <CatalogForm kind="branches" id={initial.ma_chi_nhanh} initial={initial} reload={reloadBranches} inline />) : undefined} />
      </div>
      <div id="fac-depts" className="jump-section" hidden={hideTab('fac-depts')}>
        {canFacilityWrite && <CatalogForm kind="departments" reload={reloadDepartments} recovery={deptLatch} />}
        <RemoteTable title="Khoa chuyên môn" path="/facilities/departments" refreshKey={departmentsRevision} idField="ma_khoa_phong" columns={[
          ['ma_khoa_phong', 'Mã'], ['ten_khoa_phong', 'Khoa chuyên môn'], ['loai_khoa', 'Loại'], ['ma_chi_nhanh', 'Mã chi nhánh'],
        ]} renderDetails={canFacilityWrite ? ((initial) => <CatalogForm kind="departments" id={initial.ma_khoa_phong} initial={initial} reload={reloadDepartments} inline />) : undefined} />
      </div>
      <div id="fac-rooms" className="jump-section" hidden={hideTab('fac-rooms')}>
        {canFacilityWrite && <CatalogForm kind="rooms" reload={reloadRooms} recovery={roomLatch} />}
        <RemoteTable title="Phòng khám" path="/facilities/rooms" refreshKey={roomsRevision} idField="ma_phong_kham" columns={[
          ['ma_phong_kham', 'Mã'], ['ten_phong_kham', 'Phòng khám'], ['ten_khoa_phong', 'Khoa trực thuộc'], ['ma_khoa_phong', 'Mã khoa'], ['ma_chi_nhanh', 'Mã chi nhánh'],
        ]} renderDetails={canFacilityWrite ? ((initial) => <CatalogForm kind="rooms" id={initial.ma_phong_kham} initial={initial} reload={reloadRooms} inline />) : undefined} />
      </div>
    </>}
  </section>
}
