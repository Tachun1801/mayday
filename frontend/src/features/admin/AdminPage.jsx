import { RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useResource } from '../../shared/use-resource.js'
import { useId, useState } from 'react'
import { useSession } from '../auth/context.js'
import { hasAllowedAction, isDoctorRole, isNurseRole } from '../auth/session.js'
import { AccountEditor, RoleCreateForm, StaffAssignForm, StaffCreateForm } from './AdminForms.jsx'
import { useBranchTopology } from './use-branch-topology.js'
import { AccountSessionsPanel } from './SessionPanel.jsx'
import { PermissionCreateForm, PermissionEditor } from './PermissionAdminForms.jsx'
import { RoleManagementPanel } from './RoleManagementPanel.jsx'
import { PatientUsersPanel } from './PatientUsersPanel.jsx'
import { DoctorCreatePatientForm } from '../patients/DoctorPatientTools.jsx'

export function AdminPage() {
  const { session } = useSession()
  const canAccountsRead = hasAllowedAction(session?.user, 'accounts.read')
  const canAccountsWrite = hasAllowedAction(session?.user, 'accounts.write')
  const canPermissionsRead = hasAllowedAction(session?.user, 'permissions.read')
  const canPermissionsWrite = hasAllowedAction(session?.user, 'permissions.write')
  const canSessionsRevoke = hasAllowedAction(session?.user, 'sessions.revoke')
  const [accountsRevision, setAccountsRevision] = useState(0)
  const [rolesRevision, setRolesRevision] = useState(0)
  const [permissionsRevision, setPermissionsRevision] = useState(0)
  const [requestedSection, setRequestedSection] = useState('adm-staff')
  const recovery = useMutationRecovery('admin')
  const staffLatch = recovery.forKey('admin:create-staff')
  const roleLatch = recovery.forKey('admin:create-role')
  const permissionLatch = recovery.forKey('admin:create-permission')
  const reloadAccounts = () => setAccountsRevision((value) => value + 1)
  const reloadRoles = () => setRolesRevision((value) => value + 1)
  const reloadPermissions = () => setPermissionsRevision((value) => value + 1)
  const blocked = isDoctorRole(session?.user) || isNurseRole(session?.user) || (!canAccountsRead && !canPermissionsRead && !canAccountsWrite && !canPermissionsWrite)
  const branchTopology = useBranchTopology(!blocked && (canAccountsRead || canAccountsWrite) ? session?.user?.branch_id : null)
  if (blocked) {
    return (
      <section>
        <h1>Quản trị tài khoản và quyền</h1>
        <p role="alert">Khu vực này chỉ dành cho Quản trị viên có quyền quản lý tài khoản và phân quyền.</p>
      </section>
    )
  }
  const sections = [
    canAccountsRead && { id: 'adm-staff', label: 'Nhân viên' },
    canAccountsRead && { id: 'adm-patients', label: 'Bệnh nhân' },
    (canAccountsRead && canSessionsRevoke) && { id: 'adm-sessions', label: 'Phiên đăng nhập' },
    canPermissionsRead && { id: 'adm-rbac', label: 'Vai trò & Quyền hạn' },
    (canAccountsWrite || canPermissionsWrite) && { id: 'adm-create', label: 'Tạo mới' },
  ].filter(Boolean)
  const activeSection = requestedSection === '__all__' || sections.some((s) => s.id === requestedSection)
    ? requestedSection
    : (sections[0]?.id || '__all__')

  return <section><h1>Quản trị tài khoản và quyền</h1>
    <SectionJumpBar
      tabbed
      defaultSectionId="adm-staff"
      activeId={activeSection}
      onSelect={setRequestedSection}
      allowToggleAll={Boolean(canAccountsWrite || canPermissionsWrite)}
      sections={sections}
    />
    {canAccountsRead && <div id="adm-staff" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-staff'}>
      <RemoteTable title="Tài khoản nhân viên" path="/admin/accounts" refreshKey={accountsRevision} idField="account_id" columns={[
        ['username', 'Tên đăng nhập'],
        ['full_name', 'Họ tên'],
        ['role_display_name', 'Vai trò', { render: (v, row) => v || row.role_name || (row.role_id ? `#${row.role_id}` : '—') }],
        ['branch_name', 'Chi nhánh', { render: (v, row) => v || (row.branch_id ? `#${row.branch_id}` : '—') }],
        ['department_name', 'Khoa'],
        ['room_name', 'Phòng khám'],
        ['is_active', 'Hoạt động'],
      ]} renderDetails={(account) => <><AccountEditor account={account} reload={reloadAccounts} /><StaffAssignForm key={`assign-${account.account_id}-${account.department_id || ''}-${account.room_id || ''}`} account={account} reload={reloadAccounts} topology={String(account.branch_id || '') === String(session?.user?.branch_id || '') ? branchTopology : null} /><AccountSessionsPanel accountId={account.account_id} /></>} />
    </div>}
    {canAccountsRead && <div id="adm-patients" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-patients'}>
      <PatientUsersPanel refreshKey={accountsRevision} onChanged={reloadAccounts} />
    </div>}
    {canAccountsRead && canSessionsRevoke && <div id="adm-sessions" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-sessions'}>
      <AdminSessionsTab refreshKey={accountsRevision} enabled={activeSection === '__all__' || activeSection === 'adm-sessions'} />
    </div>}
    {canPermissionsRead && <div id="adm-rbac" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-rbac'}>
      <RoleManagementPanel refreshKey={rolesRevision} reload={reloadRoles} />
      <RemoteTable title="Quyền" path="/admin/permissions" refreshKey={permissionsRevision} idField="ma_quyen_han" columns={[
        ['ma_quyen_han', 'Mã quyền'], ['ten_quyen_han', 'Tên quyền'], ['nhom_quyen', 'Nhóm'],
      ]} renderDetails={(permission) => <PermissionEditor permission={permission} reload={reloadPermissions} />} />
    </div>}
    {(canAccountsWrite || canPermissionsWrite) && <div id="adm-create" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'adm-create'}>
      {canAccountsWrite && <StaffCreateForm reload={reloadAccounts} recovery={staffLatch} topology={branchTopology} />}
      {canAccountsWrite && <DoctorCreatePatientForm onCreated={reloadAccounts} showSearchHint={false} />}
      {canPermissionsWrite && <RoleCreateForm reload={reloadRoles} recovery={roleLatch} />}
      {canPermissionsWrite && <PermissionCreateForm reload={reloadPermissions} recovery={permissionLatch} />}
    </div>}
  </section>
}

function AdminSessionsTab({ refreshKey = 0, enabled = true }) {
  const selectId = useId()
  const [selectedId, setSelectedId] = useState('')
  const staffState = useResource('/admin/accounts?page=1&limit=100', { enabled, refreshKey })
  const patientState = useResource('/admin/users?user_type=patient&page=1&limit=100', { enabled, refreshKey })
  const staffItems = Array.isArray(staffState.data?.items) ? staffState.data.items : []
  const patientItems = Array.isArray(patientState.data) ? patientState.data : []
  const hasMoreStaff = Number(staffState.data?.total || 0) > staffItems.length
  const hasMorePatients = Number(patientState.data?.total || 0) > patientItems.length

  return (
    <div className="data-block">
      <h2>Quản lý phiên đăng nhập theo tài khoản</h2>
      <p className="field-hint" style={{ marginTop: 0 }}>
        Chọn một tài khoản nhân viên hoặc bệnh nhân để xem các phiên đang hoạt động và thu hồi khẩn cấp khi cần.
        {(hasMoreStaff || hasMorePatients) && ' Danh sách chọn nhanh hiển thị 100 tài khoản đầu mỗi nhóm; với tài khoản khác vui lòng mở chi tiết trực tiếp tại tab Nhân viên hoặc Bệnh nhân.'}
      </p>
      {(staffState.loading || patientState.loading) && <p role="status">Đang tải danh sách tài khoản…</p>}
      {(staffState.error || patientState.error) && (
        <ResourceState loading={false} error={staffState.error || patientState.error} retry={() => { staffState.retry(); patientState.retry() }} />
      )}
      {!staffState.loading && !patientState.loading && (
        <label htmlFor={selectId}>Chọn tài khoản cần quản lý phiên
          <select id={selectId} value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
            <option value="">-- Chọn tài khoản --</option>
            {staffItems.length > 0 && (
              <optgroup label="Nhân viên">
                {staffItems.map((acc) => (
                  <option key={`s-${acc.account_id}`} value={String(acc.account_id)}>
                    #{acc.account_id} · {acc.full_name} ({acc.username || acc.role_display_name || acc.role_name})
                  </option>
                ))}
              </optgroup>
            )}
            {patientItems.length > 0 && (
              <optgroup label="Bệnh nhân">
                {patientItems.map((acc) => (
                  <option key={`p-${acc.user_id}`} value={String(acc.user_id)}>
                    #{acc.user_id} · {acc.full_name} ({acc.phone || 'Bệnh nhân'})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {selectedId && <AccountSessionsPanel key={selectedId} accountId={selectedId} />}
    </div>
  )
}
