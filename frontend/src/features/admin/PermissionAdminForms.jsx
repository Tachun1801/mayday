import { useId, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

export function PermissionCreateForm({ reload, recovery }) {
  const { session } = useSession()
  const id = useId()
  const mutation = useMutation('/permissions', 'POST', reload, { recovery, kind: 'create' })
  if (!hasAllowedAction(session?.user, 'permissions.write')) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const description = String(form.get('description') || '').trim()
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
    <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Danh mục quyền mới</legend>
        <label htmlFor={`${id}-name`}>Tên quyền<input id={`${id}-name`} name="name" required maxLength={100} /></label>
        <label htmlFor={`${id}-description`}>Mô tả<textarea id={`${id}-description`} name="description" maxLength={8000} /></label>
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Tạo quyền'}</button>
      </fieldset>
      <MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}

export function PermissionEditor({ permission, reload }) {
  const { session, signOut } = useSession()
  const id = useId()
  const permId = permission.ma_quyen_han
  const mutation = useMutation(`/permissions/${encodeURIComponent(permId)}`, 'PUT', reload, { kind: 'update' })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  if (!hasAllowedAction(session?.user, 'permissions.write')) return null

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const description = String(form.get('description') || '').trim()
    const payload = { name }
    if (description) payload.description = description
    mutation.save(payload)
  }

  async function removePermission() {
    if (deleting || !session?.token) return
    const expectedSessionId = session.id
    setDeleting(true)
    setDeleteError('')
    try {
      await requestApi(`/permissions/${encodeURIComponent(permId)}`, { method: 'DELETE', token: session.token })
      setConfirmDelete(false)
      reload?.()
    } catch (failure) {
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setDeleteError(failure.message)
    } finally {
      setDeleting(false)
    }
  }

  return <div>
    <form key={permission.ten_quyen_han} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback || deleting}>
        <legend>Sửa quyền #{permId}</legend>
        <label htmlFor={`${id}-name`}>Tên quyền<input id={`${id}-name`} name="name" required maxLength={100} defaultValue={permission.ten_quyen_han || ''} /></label>
        <label htmlFor={`${id}-description`}>Mô tả<textarea id={`${id}-description`} name="description" maxLength={8000} /></label>
        <p>Các quyền lõi dùng cho RBAC (`manage_medical_records`, `manage_clinical`, `manage_users_v2`) được máy chủ bảo vệ không cho đổi tên hoặc xóa.</p>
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
    {confirmDelete ? (
      <div role="status">
        <span>Xác nhận xóa quyền #{permId} ({permission.ten_quyen_han})? </span>
        <button type="button" disabled={deleting} onClick={removePermission}>{deleting ? 'Đang xóa…' : 'Xác nhận xóa quyền'}</button>
        <button type="button" className="secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>Hủy</button>
      </div>
    ) : (
      <button type="button" className="secondary" disabled={deleting} onClick={() => setConfirmDelete(true)}>Xóa quyền</button>
    )}
    {deleteError && <p role="alert" className="error">{deleteError}</p>}
  </div>
}
