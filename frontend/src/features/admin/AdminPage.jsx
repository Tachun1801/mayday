import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useState } from 'react'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { AccountEditor, RoleCreateForm, RolePermissionEditor, RoleSessionPolicyForm, StaffAssignForm, StaffCreateForm } from './AdminForms.jsx'
import { AccountSessionsPanel } from './SessionPanel.jsx'
import { PermissionCreateForm, PermissionEditor } from './PermissionAdminForms.jsx'
import { PatientUsersPanel } from './PatientUsersPanel.jsx'
import { DoctorCreatePatientForm } from '../patients/DoctorPatientTools.jsx'

export function AdminPage() {
  const { session } = useSession()
  const canAccountsRead = hasAllowedAction(session?.user, 'accounts.read')
  const canAccountsWrite = hasAllowedAction(session?.user, 'accounts.write')
  const canPermissionsRead = hasAllowedAction(session?.user, 'permissions.read')
  const canPermissionsWrite = hasAllowedAction(session?.user, 'permissions.write')
  const [accountsRevision, setAccountsRevision] = useState(0)
  const [rolesRevision, setRolesRevision] = useState(0)
  const [permissionsRevision, setPermissionsRevision] = useState(0)
  const [requestedSection, setRequestedSection] = useState('adm-accounts')
  const recovery = useMutationRecovery('admin')
  const staffLatch = recovery.forKey('admin:create-staff')
  const roleLatch = recovery.forKey('admin:create-role')
  const permissionLatch = recovery.forKey('admin:create-permission')
  const reloadAccounts = () => setAccountsRevision((value) => value + 1)
  const reloadRoles = () => setRolesRevision((value) => value + 1)
  const reloadPermissions = () => setPermissionsRevision((value) => value + 1)
  if (!canAccountsRead && !canPermissionsRead && !canAccountsWrite && !canPermissionsWrite) {
    return (
      <section>
        <h1>Quản trị tài khoản và quyền</h1>
        <p role="alert">Khu vực này chỉ dành cho Quản trị viên có quyền quản lý tài khoản và phân quyền.</p>
      </section>
    )
  }
  const sections = [
    canAccountsRead && { id: 'adm-accounts', label: 'Tài khoản nhân viên & bệnh nhân' },
    canPermissionsRead && { id: 'adm-rbac', label: 'Vai trò & Quyền hạn' },
    (canAccountsWrite || canPermissionsWrite) && { id: 'adm-create', label: 'Tạo mới nhanh' },
  ].filter(Boolean)
  const activeSection = requestedSection === '__all__' || sections.some((s) => s.id === requestedSection)
    ? requestedSection
    : (sections[0]?.id || '__all__')

  return <section><h1>Quản trị tài khoản và quyền</h1>
    <SectionJumpBar
      tabbed
      defaultSectionId="adm-accounts"
      activeId={activeSection}
      onSelect={setRequestedSection}
      allowToggleAll={Boolean(canAccountsWrite || canPermissionsWrite)}
      sections={sections}
    />
    {canAccountsRead && <div id="adm-accounts" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-accounts'}>
      <RemoteTable title="Tài khoản nhân viên" path="/admin/accounts" refreshKey={accountsRevision} idField="account_id" columns={[
        ['account_id', 'Mã tài khoản'], ['username', 'Tên đăng nhập'], ['full_name', 'Họ tên'], ['role_id', 'Mã vai trò'], ['department_name', 'Khoa'], ['room_name', 'Phòng khám'], ['is_active', 'Hoạt động'], ['branch_id', 'Mã chi nhánh'],
      ]} renderDetails={(account) => <><AccountEditor account={account} reload={reloadAccounts} /><StaffAssignForm key={`assign-${account.account_id}-${account.department_id || ''}-${account.room_id || ''}`} account={account} reload={reloadAccounts} /><AccountSessionsPanel accountId={account.account_id} /></>} />
      <PatientUsersPanel refreshKey={accountsRevision} onChanged={reloadAccounts} />
    </div>}
    {canPermissionsRead && <div id="adm-rbac" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-rbac'}>
      <RemoteTable title="Vai trò" path="/admin/roles" refreshKey={rolesRevision} idField="ma_vai_tro" columns={[
        ['ma_vai_tro', 'Mã vai trò'], ['ten_vai_tro', 'Tên vai trò'], ['ten_hien_thi', 'Tên hiển thị'], ['thoi_han_refresh_token', 'Refresh TTL'], ['han_tuyet_doi_phien', 'Hạn tuyệt đối phiên'],
      ]} renderDetails={(role) => <><RoleSessionPolicyForm role={role} reload={reloadRoles} /><RolePermissionEditor roleId={role.ma_vai_tro} /></>} />
      <RemoteTable title="Quyền" path="/admin/permissions" refreshKey={permissionsRevision} idField="ma_quyen_han" columns={[
        ['ma_quyen_han', 'Mã quyền'], ['ten_quyen_han', 'Tên quyền'], ['nhom_quyen', 'Nhóm'],
      ]} renderDetails={(permission) => <PermissionEditor permission={permission} reload={reloadPermissions} />} />
    </div>}
    {(canAccountsWrite || canPermissionsWrite) && <div id="adm-create" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-create'}>
      {canAccountsWrite && <StaffCreateForm reload={reloadAccounts} recovery={staffLatch} />}
      {canAccountsWrite && <DoctorCreatePatientForm onCreated={reloadAccounts} showSearchHint={false} />}
      {canPermissionsWrite && <RoleCreateForm reload={reloadRoles} recovery={roleLatch} />}
      {canPermissionsWrite && <PermissionCreateForm reload={reloadPermissions} recovery={permissionLatch} />}
    </div>}
  </section>
}
