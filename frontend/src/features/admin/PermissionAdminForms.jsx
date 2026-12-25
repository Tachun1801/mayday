import { useId, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

export function PermissionCreateForm({ reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const mutation = useMutation('/permissions', 'POST', reload, { recovery, kind: 'create' })
  if (!hasAllowedAction(session?.user, 'permissions.write')) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const description = String(form.get('description') || '').trim()
    if (!name) {
      setError('Vui lòng nhập tên quyền.')
      return
    }
    setError('')
    const payload = { name }
    if (description) payload.description = description
    mutation.save(payload)
  }
  const readback = {
    path: '/admin/permissions',
    paginated: true,
    mode: 'create',
    idField: 'ma_quyen_han',
    columns: [['ma_quyen_han', 'Mã quyền'], ['ten_quyen_han', 'Tên quyền'], ['nhom_quyen', 'Nhóm']],
  }
  return <details><summary>Tạo quyền mới</summary>
    <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending} noValidate>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Danh mục quyền mới</legend>
        <label htmlFor={`${id}-name`}>Tên quyền<input id={`${id}-name`} name="name" required maxLength={100} placeholder="VD: export_reports" /></label>
        <label htmlFor={`${id}-description`}>Mô tả<textarea id={`${id}-description`} name="description" maxLength={8000} placeholder="Mô tả phạm vi quyền (tùy chọn)" /></label>
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Tạo quyền'}</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}

const CORE_RBAC_PERMISSIONS = new Set([
  'manage_medical_records',
  'manage_clinical',
  'manage_users_v2',
  'THU_HOI_PHIEN_DANG_NHAP',
])

export function PermissionEditor({ permission, reload }) {
  const { session } = useSession()
  const id = useId()
  const permId = permission.ma_quyen_han
  const isCore = CORE_RBAC_PERMISSIONS.has(String(permission.ten_quyen_han || ''))
  const mutation = useMutation(`/permissions/${encodeURIComponent(permId)}`, 'PUT', reload, { kind: 'update' })

  if (!hasAllowedAction(session?.user, 'permissions.write')) return null

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = isCore ? String(permission.ten_quyen_han || '') : String(form.get('name') || '').trim()
    const description = String(form.get('description') || '').trim()
    const payload = { name }
    if (description) payload.description = description
    mutation.save(payload)
  }

  return <div>
    <form key={permission.ten_quyen_han} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Sửa quyền #{permId}</legend>
        <label htmlFor={`${id}-name`}>Tên quyền
          <input id={`${id}-name`} name="name" required maxLength={100} defaultValue={permission.ten_quyen_han || ''} disabled={isCore} />
        </label>
        <label htmlFor={`${id}-description`}>Mô tả mới (để trống nếu giữ nguyên mô tả hiện tại)<textarea id={`${id}-description`} name="description" maxLength={8000} placeholder="Để trống sẽ giữ nguyên mô tả hiện tại" /></label>
        <p className="field-hint">
          Các quyền lõi dùng cho RBAC (<code className="code-tag">manage_medical_records</code>, <code className="code-tag">manage_clinical</code>, <code className="code-tag">manage_users_v2</code>, <code className="code-tag">THU_HOI_PHIEN_DANG_NHAP</code>) được hệ thống bảo vệ không cho đổi tên hoặc xóa.
        </p>
        <button type="submit">Lưu thay đổi quyền</button>
      </fieldset>
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: '/admin/permissions',
        paginated: true,
        mode: 'update',
        idField: 'ma_quyen_han',
        columns: [['ma_quyen_han', 'Mã quyền'], ['ten_quyen_han', 'Tên quyền']],
        findTarget: (data) => data?.items?.find((row) => String(row.ma_quyen_han) === String(permId)) || null,
        apply: () => reload?.(),
      }} />
    </form>
    {!isCore && (
      <ConfirmDeleteButton
        path={`/permissions/${encodeURIComponent(permId)}`}
        label="Xóa quyền"
        confirmLabel={`Xác nhận xóa quyền #${permId} (${permission.ten_quyen_han})?`}
        onDeleted={reload}
      />
    )}
  </div>
}
