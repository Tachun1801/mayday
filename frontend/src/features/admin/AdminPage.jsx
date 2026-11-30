import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useState } from 'react'
import { AccountEditor, RoleCreateForm, RolePermissionEditor, StaffCreateForm } from './AdminForms.jsx'

export function AdminPage() {
  const [accountsRevision, setAccountsRevision] = useState(0)
  const [rolesRevision, setRolesRevision] = useState(0)
  const recovery = useMutationRecovery('admin')
  const staffLatch = recovery.forKey('admin:create-staff')
  const roleLatch = recovery.forKey('admin:create-role')
  const reloadAccounts = () => setAccountsRevision((value) => value + 1)
  const reloadRoles = () => setRolesRevision((value) => value + 1)
  return <section><h1>Quản trị tài khoản và quyền</h1>
    <StaffCreateForm reload={reloadAccounts} recovery={staffLatch} />
    <RoleCreateForm reload={reloadRoles} recovery={roleLatch} />
    <RemoteTable title="Tài khoản" path="/admin/accounts" refreshKey={accountsRevision} idField="account_id" columns={[
      ['account_id', 'Mã tài khoản'], ['username', 'Tên đăng nhập'], ['full_name', 'Họ tên'], ['role_id', 'Mã vai trò'], ['is_active', 'Hoạt động'], ['branch_id', 'Mã chi nhánh'],
    ]} renderDetails={(account) => <AccountEditor account={account} reload={reloadAccounts} />} />
    <RemoteTable title="Vai trò" path="/admin/roles" refreshKey={rolesRevision} idField="ma_vai_tro" columns={[
      ['ma_vai_tro', 'Mã vai trò'], ['ten_vai_tro', 'Tên vai trò'], ['ten_hien_thi', 'Tên hiển thị'],
    ]} renderDetails={(role) => <RolePermissionEditor roleId={role.ma_vai_tro} />} />
    <RemoteTable title="Quyền" path="/admin/permissions" idField="ma_quyen_han" columns={[
      ['ma_quyen_han', 'Mã quyền'], ['ten_quyen_han', 'Tên quyền'], ['nhom_quyen', 'Nhóm'],
    ]} />
  </section>
}
