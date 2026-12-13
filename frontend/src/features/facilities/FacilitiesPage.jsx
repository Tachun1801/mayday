import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useId, useState } from 'react'
import { CatalogForm } from '../catalogs/CatalogForm.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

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
    path: '/facilities/branches',
    paginated: true,
    mode: 'create',
    idField: 'ma_chi_nhanh',
    columns: [['ma_chi_nhanh', 'Mã'], ['ten_chi_nhanh', 'Chi nhánh'], ['dia_chi', 'Địa chỉ']],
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

export function FacilitiesPage() {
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
    <RemoteTable title="Chi nhánh" path="/facilities/branches" refreshKey={branchesRevision} idField="ma_chi_nhanh" columns={[
      ['ma_chi_nhanh', 'Mã'], ['ten_chi_nhanh', 'Chi nhánh'], ['dia_chi', 'Địa chỉ'], ['so_dien_thoai', 'Điện thoại'],
    ]} renderDetails={(initial) => <><CatalogForm kind="branches" id={initial.ma_chi_nhanh} initial={initial} reload={reloadBranches} /><FacilityDeleteAction kind="branches" id={initial.ma_chi_nhanh} label="chi nhánh" onDeleted={reloadBranches} /></>} />
    <CatalogForm kind="departments" reload={reloadDepartments} recovery={deptLatch} />
    <RemoteTable title="Khoa/phòng" path="/facilities/departments" refreshKey={departmentsRevision} idField="ma_khoa_phong" columns={[
      ['ma_khoa_phong', 'Mã'], ['ten_khoa_phong', 'Khoa/phòng'], ['loai_khoa', 'Loại'], ['ma_chi_nhanh', 'Mã chi nhánh'],
    ]} renderDetails={(initial) => <><CatalogForm kind="departments" id={initial.ma_khoa_phong} initial={initial} reload={reloadDepartments} /><FacilityDeleteAction kind="departments" id={initial.ma_khoa_phong} label="khoa/phòng" onDeleted={reloadDepartments} /></>} />
    <CatalogForm kind="rooms" reload={reloadRooms} recovery={roomLatch} />
    <RemoteTable title="Phòng khám" path="/facilities/rooms" refreshKey={roomsRevision} idField="ma_phong_kham" columns={[
      ['ma_phong_kham', 'Mã'], ['ten_phong_kham', 'Phòng khám'], ['ma_chi_nhanh', 'Mã chi nhánh'],
    ]} renderDetails={(initial) => <><CatalogForm kind="rooms" id={initial.ma_phong_kham} initial={initial} reload={reloadRooms} /><FacilityDeleteAction kind="rooms" id={initial.ma_phong_kham} label="phòng khám" onDeleted={reloadRooms} /></>} />
  </section>
}
