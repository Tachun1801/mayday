import { useId, useState } from 'react'
import { useResource } from '../../shared/use-resource.js'
import { useExistingEntry } from '../../shared/use-existing-entry.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { RolePermissionEditor, RoleSessionPolicyForm } from './AdminForms.jsx'

const CORE_ROLE_NAMES = new Set(['admin', 'bac_si', 'dieu_duong', 'benh_nhan'])

export function RoleManagementPanel({ refreshKey = 0, reload }) {
  const id = useId()
  const [selectedId, setSelectedId] = useState('')
  const state = useResource('/roles', { refreshKey })
  const roles = Array.isArray(state.data) ? state.data : []
  const selectedRole = roles.find((role) => String(role.id) === selectedId)

  return <div className="data-block">
    <h2>Vai trò</h2>
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      !Array.isArray(state.data) ? <p role="alert">Phản hồi danh sách vai trò không hợp lệ.</p>
        : roles.length === 0 ? <p>Chưa có vai trò.</p>
          : <>
            <label htmlFor={id}>Chọn vai trò để quản lý
              <select id={id} value={selectedRole ? selectedId : ''} onChange={(event) => setSelectedId(event.target.value)}>
                <option value="">-- Chọn vai trò --</option>
                {roles.map((role) => <option key={role.id} value={String(role.id)}>
                  #{role.id} · {role.display_name || role.name}
                </option>)}
              </select>
            </label>
            {selectedRole && (
              <SelectedRoleSettings
                key={selectedId}
                roleId={selectedId}
                roleName={selectedRole.name}
                refreshKey={refreshKey}
                reload={reload}
                onDeleted={() => {
                  setSelectedId('')
                  reload?.()
                }}
              />
            )}
          </>
    )}
  </div>
}

function SelectedRoleSettings({ roleId, roleName, refreshKey, reload, onDeleted }) {
  const { session } = useSession()
  // The full role catalogue omits session policy fields. Read the selected role
  // through the existing paged API without exposing page controls in the form.
  const state = useExistingEntry('/admin/roles', 'ma_vai_tro', roleId, { refreshKey })
  if (state.loading || state.error) return <ResourceState {...state} />
  if (!state.entry) return <p role="alert">Vai trò không còn tồn tại. Hãy tải lại danh sách.</p>
  const normalizedName = String(roleName || state.entry.ten_vai_tro || '').trim().toLowerCase()
  const isCoreRole = CORE_ROLE_NAMES.has(normalizedName)
  const isOwnRole = String(session?.user?.role_id || '') === String(roleId)
  const canDelete = hasAllowedAction(session?.user, 'permissions.write') && !isCoreRole && !isOwnRole
  return <>
    <RoleSessionPolicyForm role={state.entry} reload={reload} />
    <RolePermissionEditor roleId={roleId} />
    {canDelete && (
      <div style={{ marginTop: '0.75rem' }}>
        <ConfirmDeleteButton
          path={`/admin/roles/${encodeURIComponent(roleId)}`}
          label="Xóa vai trò"
          confirmLabel={`Xác nhận xóa vai trò #${roleId} (${state.entry.ten_hien_thi || state.entry.ten_vai_tro})? Chỉ xóa được khi chưa có tài khoản nào được gán vai trò này.`}
          onDeleted={onDeleted}
        />
      </div>
    )}
  </>
}
