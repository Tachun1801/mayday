import { DataTable, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useMutation } from '../../shared/use-mutation.js'
import { useResource } from '../../shared/use-resource.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useId, useState } from 'react'
import { CatalogForm } from '../catalogs/CatalogForm.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

const normalizeBranchList = (rows) => (Array.isArray(rows) ? { items: rows, total: rows.length } : rows)

export function FacilityDeleteAction({ kind, id, label, onDeleted }) {
  const { session } = useSession()
  if (!id || !hasAllowedAction(session?.user, 'accounts.write')) return null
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
  if (!hasAllowedAction(session?.user, 'accounts.write')) return null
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
  return <details><summary>Cập nhật chi nhánh</summary>
    <form key={JSON.stringify(branch)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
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
  </details>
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

function AdminDepartmentsSection({ refreshKey, reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const [branchFilter, setBranchFilter] = useState('')
  const canWrite = hasAllowedAction(session?.user, 'accounts.write')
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

  return <section aria-label="Khoa/phòng toàn hệ thống">
    <h2>Khoa/phòng</h2>
    <label htmlFor={`${id}-filter`}>Lọc theo mã chi nhánh (bỏ trống = toàn hệ thống)<input id={`${id}-filter`} inputMode="numeric" pattern="[1-9][0-9]*" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value.replace(/[^0-9]/g, ''))} placeholder="VD: 1" /></label>
    {canWrite && <details><summary>Thêm khoa/phòng đa chi nhánh</summary>
      <form key={createMutation.recovery.generation} onSubmit={submitCreate} className="intake-form" aria-busy={createMutation.pending}>
        <fieldset disabled={createMutation.pending || createMutation.requiresReadback}>
          <legend>Tạo khoa/phòng mới</legend>
          <label htmlFor={`${id}-name`}>Tên khoa/phòng<input id={`${id}-name`} name="name" required maxLength={150} /></label>
          <label htmlFor={`${id}-branch`}>Mã chi nhánh<input id={`${id}-branch`} name="branch_id" required inputMode="numeric" pattern="[1-9][0-9]*" /></label>
          <label htmlFor={`${id}-type`}>Loại khoa (mặc định: Chuyen khoa)<input id={`${id}-type`} name="department_type" maxLength={50} placeholder="Chuyen khoa" /></label>
          <label htmlFor={`${id}-desc`}>Mô tả<textarea id={`${id}-desc`} name="description" maxLength={8000} /></label>
          <button type="submit">{createMutation.pending ? 'Đang lưu…' : 'Tạo khoa/phòng'}</button>
        </fieldset>
        <MutationStatus mutation={createMutation} reload={reload} readback={{
          path: '/departments',
          mode: 'create',
          idField: 'id',
          columns: [['id', 'Mã'], ['name', 'Khoa/phòng'], ['branch_id', 'Mã chi nhánh']],
          normalize: normalizeBranchList,
        }} />
      </form>
    </details>}
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      <DataTable
        title="Khoa/phòng"
        items={items}
        idField="id"
        columns={[
          ['id', 'Mã'], ['name', 'Khoa/phòng'], ['department_type', 'Loại'], ['branch_id', 'Mã chi nhánh'], ['description', 'Mô tả'],
        ]}
        renderDetails={(dept) => <>
          <AdminDepartmentEditor dept={dept} reload={reload} />
          <FacilityDeleteAction kind="departments" id={dept.id} label="khoa/phòng" onDeleted={reload} />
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
  return <details><summary>Cập nhật khoa/phòng</summary>
    <form key={JSON.stringify(dept)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật khoa/phòng #{dept.id}</legend>
        <label htmlFor={`${id}-name`}>Tên khoa/phòng<input id={`${id}-name`} name="name" required maxLength={150} defaultValue={dept.name || ''} /></label>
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
        fields: [['id', 'Mã'], ['name', 'Khoa/phòng'], ['department_type', 'Loại'], ['branch_id', 'Mã chi nhánh']],
        apply: () => reload?.(),
      }} />
    </form>
  </details>
}

function AdminRoomEditor({ room, reload }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const mutation = useMutation(`/rooms/${encodeURIComponent(room.id)}`, 'PUT', reload, { kind: 'update' })
  if (!hasAllowedAction(session?.user, 'accounts.write')) return null
  function submit(event) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') || '').trim()
    if (name === (room.name || '')) { setError('Chưa có thay đổi để lưu.'); return }
    setError('')
    mutation.save({ name })
  }
  return <details><summary>Cập nhật phòng khám</summary>
    <form key={JSON.stringify(room)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật phòng khám #{room.id}</legend>
        <label htmlFor={`${id}-name`}>Tên phòng khám<input id={`${id}-name`} name="name" required maxLength={150} defaultValue={room.name || ''} /></label>
        <button type="submit">Lưu thay đổi</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: `/rooms/${encodeURIComponent(room.id)}`,
        mode: 'update',
        expectedIdField: 'id',
        expectedId: String(room.id),
        fields: [['id', 'Mã'], ['name', 'Phòng khám'], ['branch_id', 'Mã chi nhánh']],
        apply: () => reload?.(),
      }} />
    </form>
  </details>
}

function AdminRoomsSection({ refreshKey, reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const [branchFilter, setBranchFilter] = useState('')
  const canWrite = hasAllowedAction(session?.user, 'accounts.write')
  const queryPath = branchFilter ? `/rooms?branch_id=${encodeURIComponent(branchFilter)}` : '/rooms'
  const state = useResource(queryPath, { refreshKey })
  const createMutation = useMutation('/rooms', 'POST', reload, { recovery, kind: 'create' })
  const items = Array.isArray(state.data) ? state.data : []

  function submitCreate(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    createMutation.save({
      name: String(form.get('name') || '').trim(),
      branch_id: String(form.get('branch_id') || '').trim(),
    })
  }

  return <section aria-label="Phòng khám toàn hệ thống">
    <h2>Phòng khám</h2>
    <label htmlFor={`${id}-filter`}>Lọc theo mã chi nhánh (bỏ trống = toàn hệ thống)<input id={`${id}-filter`} inputMode="numeric" pattern="[1-9][0-9]*" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value.replace(/[^0-9]/g, ''))} placeholder="VD: 1" /></label>
    {canWrite && <details><summary>Thêm phòng khám đa chi nhánh</summary>
      <form key={createMutation.recovery.generation} onSubmit={submitCreate} className="intake-form" aria-busy={createMutation.pending}>
        <fieldset disabled={createMutation.pending || createMutation.requiresReadback}>
          <legend>Tạo phòng khám mới (gắn trực tiếp chi nhánh theo DB)</legend>
          <label htmlFor={`${id}-name`}>Tên phòng khám<input id={`${id}-name`} name="name" required maxLength={150} /></label>
          <label htmlFor={`${id}-branch`}>Mã chi nhánh<input id={`${id}-branch`} name="branch_id" required inputMode="numeric" pattern="[1-9][0-9]*" /></label>
          <button type="submit">{createMutation.pending ? 'Đang lưu…' : 'Tạo phòng khám'}</button>
        </fieldset>
        <MutationStatus mutation={createMutation} reload={reload} readback={{
          path: '/rooms',
          mode: 'create',
          idField: 'id',
          columns: [['id', 'Mã'], ['name', 'Phòng khám'], ['branch_id', 'Mã chi nhánh']],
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
          ['id', 'Mã'], ['name', 'Phòng khám'], ['branch_id', 'Mã chi nhánh'],
        ]}
        renderDetails={(room) => <>
          <AdminRoomEditor room={room} reload={reload} />
          <FacilityDeleteAction kind="rooms" id={room.id} label="phòng khám" onDeleted={reload} />
        </>}
      />
    )}
  </section>
}

export function FacilitiesPage() {
  const { session } = useSession()
  const isAdmin = hasAllowedAction(session?.user, 'accounts.read')
  const canFacilityWrite = hasAllowedAction(session?.user, 'facilities.write')
  const [branchesRevision, setBranchesRevision] = useState(0)
  const [departmentsRevision, setDepartmentsRevision] = useState(0)
  const [roomsRevision, setRoomsRevision] = useState(0)
  const recovery = useMutationRecovery('facilities')
  const branchLatch = recovery.forKey('facility:create-branch')
  const deptLatch = recovery.forKey('facility:create-department')
  const roomLatch = recovery.forKey('facility:create-room')
  const reloadBranches = () => setBranchesRevision((value) => value + 1)
  const reloadDepartments = () => setDepartmentsRevision((value) => value + 1)
  const reloadRooms = () => setRoomsRevision((value) => value + 1)
  return <section><h1>Cơ sở y tế</h1>
    <BranchCreateForm reload={reloadBranches} recovery={branchLatch} />
    {isAdmin ? <>
      <AdminBranchesSection refreshKey={branchesRevision} reload={reloadBranches} />
      <AdminDepartmentsSection refreshKey={departmentsRevision} reload={reloadDepartments} recovery={deptLatch} />
      <AdminRoomsSection refreshKey={roomsRevision} reload={reloadRooms} recovery={roomLatch} />
    </> : <>
      <RemoteTable title="Chi nhánh" path="/facilities/branches" refreshKey={branchesRevision} idField="ma_chi_nhanh" columns={[
        ['ma_chi_nhanh', 'Mã'], ['ten_chi_nhanh', 'Chi nhánh'], ['dia_chi', 'Địa chỉ'], ['so_dien_thoai', 'Điện thoại'],
      ]} renderDetails={(initial) => <>{canFacilityWrite && <CatalogForm kind="branches" id={initial.ma_chi_nhanh} initial={initial} reload={reloadBranches} />}<FacilityDeleteAction kind="branches" id={initial.ma_chi_nhanh} label="chi nhánh" onDeleted={reloadBranches} /></>} />
      {canFacilityWrite && <CatalogForm kind="departments" reload={reloadDepartments} recovery={deptLatch} />}
      <RemoteTable title="Khoa/phòng" path="/facilities/departments" refreshKey={departmentsRevision} idField="ma_khoa_phong" columns={[
        ['ma_khoa_phong', 'Mã'], ['ten_khoa_phong', 'Khoa/phòng'], ['loai_khoa', 'Loại'], ['ma_chi_nhanh', 'Mã chi nhánh'],
      ]} renderDetails={(initial) => <>{canFacilityWrite && <CatalogForm kind="departments" id={initial.ma_khoa_phong} initial={initial} reload={reloadDepartments} />}<FacilityDeleteAction kind="departments" id={initial.ma_khoa_phong} label="khoa/phòng" onDeleted={reloadDepartments} /></>} />
      {canFacilityWrite && <CatalogForm kind="rooms" reload={reloadRooms} recovery={roomLatch} />}
      <RemoteTable title="Phòng khám" path="/facilities/rooms" refreshKey={roomsRevision} idField="ma_phong_kham" columns={[
        ['ma_phong_kham', 'Mã'], ['ten_phong_kham', 'Phòng khám'], ['ma_chi_nhanh', 'Mã chi nhánh'],
      ]} renderDetails={(initial) => <>{canFacilityWrite && <CatalogForm kind="rooms" id={initial.ma_phong_kham} initial={initial} reload={reloadRooms} />}<FacilityDeleteAction kind="rooms" id={initial.ma_phong_kham} label="phòng khám" onDeleted={reloadRooms} /></>} />
    </>}
  </section>
}
