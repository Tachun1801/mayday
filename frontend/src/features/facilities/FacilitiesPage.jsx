import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useState } from 'react'
import { CatalogForm } from '../catalogs/CatalogForm.jsx'

export function FacilitiesPage() {
  const [branchesRevision, setBranchesRevision] = useState(0)
  const [departmentsRevision, setDepartmentsRevision] = useState(0)
  const [roomsRevision, setRoomsRevision] = useState(0)
  const recovery = useMutationRecovery('facilities')
  const deptLatch = recovery.forKey('facility:create-department')
  const roomLatch = recovery.forKey('facility:create-room')
  const reloadBranches = () => setBranchesRevision((value) => value + 1)
  const reloadDepartments = () => setDepartmentsRevision((value) => value + 1)
  const reloadRooms = () => setRoomsRevision((value) => value + 1)
  return <section><h1>Cơ sở y tế</h1>
    <RemoteTable title="Chi nhánh" path="/facilities/branches" refreshKey={branchesRevision} idField="ma_chi_nhanh" columns={[
      ['ma_chi_nhanh', 'Mã'], ['ten_chi_nhanh', 'Chi nhánh'], ['dia_chi', 'Địa chỉ'], ['so_dien_thoai', 'Điện thoại'],
    ]} renderDetails={(initial) => <CatalogForm kind="branches" id={initial.ma_chi_nhanh} initial={initial} reload={reloadBranches} />} />
    <CatalogForm kind="departments" reload={reloadDepartments} recovery={deptLatch} />
    <RemoteTable title="Khoa/phòng" path="/facilities/departments" refreshKey={departmentsRevision} idField="ma_khoa_phong" columns={[
      ['ma_khoa_phong', 'Mã'], ['ten_khoa_phong', 'Khoa/phòng'], ['loai_khoa', 'Loại'], ['ma_chi_nhanh', 'Mã chi nhánh'],
    ]} renderDetails={(initial) => <CatalogForm kind="departments" id={initial.ma_khoa_phong} initial={initial} reload={reloadDepartments} />} />
    <CatalogForm kind="rooms" reload={reloadRooms} recovery={roomLatch} />
    <RemoteTable title="Phòng khám" path="/facilities/rooms" refreshKey={roomsRevision} idField="ma_phong_kham" columns={[
      ['ma_phong_kham', 'Mã'], ['ten_phong_kham', 'Phòng khám'], ['ma_chi_nhanh', 'Mã chi nhánh'],
    ]} renderDetails={(initial) => <CatalogForm kind="rooms" id={initial.ma_phong_kham} initial={initial} reload={reloadRooms} />} />
  </section>
}
