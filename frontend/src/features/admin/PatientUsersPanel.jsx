import { useId, useState } from 'react'
import { DataTable, Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { useResource } from '../../shared/use-resource.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { AccountSessionsPanel } from './SessionPanel.jsx'
import { buildPatientUserPatch } from './patient-user-patch.js'

function PatientUserEditor({ user, reload }) {
  const { session } = useSession()
  const id = useId()
  const [error, setError] = useState('')
  const canWrite = hasAllowedAction(session?.user, 'accounts.write')
  const isSelf = String(user.user_id) === String(session?.user?.account_id)
  const mutation = useMutation(`/admin/users/${encodeURIComponent(user.user_id)}`, 'PUT', reload, {
    kind: 'update',
    validateResponse: (data) => Boolean(data && typeof data === 'object' && String(data.user_id) === String(user.user_id)),
  })
  if (!canWrite) return null

  function submit(event) {
    event.preventDefault()
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    const built = buildPatientUserPatch(user, raw, { isSelf })
    if (built.error) {
      setError(built.error)
      return
    }
    setError('')
    mutation.save(built.patch)
  }

  return <div>
    <form key={JSON.stringify(user)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật tài khoản bệnh nhân #{user.user_id}</legend>
        <p>Số điện thoại (chỉ xem): <strong>{user.phone || '—'}</strong></p>
        <label htmlFor={`${id}-name`}>Họ tên<input id={`${id}-name`} name="full_name" required maxLength={150} defaultValue={user.full_name || ''} /></label>
        {!isSelf && (
          <label htmlFor={`${id}-active`}>Trạng thái hoạt động
            <select id={`${id}-active`} name="is_active" defaultValue={String(Boolean(user.is_active))}>
              <option value="true">Hoạt động</option>
              <option value="false">Ngừng hoạt động (khóa đăng nhập)</option>
            </select>
          </label>
        )}
        <button type="submit">Lưu thay đổi</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reload} readback={{
        path: `/admin/users/${encodeURIComponent(user.user_id)}`,
        mode: 'update',
        expectedIdField: 'user_id',
        expectedId: String(user.user_id),
        fields: [['user_id', 'Mã tài khoản'], ['full_name', 'Họ tên'], ['phone', 'Số điện thoại'], ['is_active', 'Hoạt động']],
        apply: () => reload?.(),
      }} />
    </form>
    {!isSelf && (
      <ConfirmDeleteButton
        path={`/admin/users/${encodeURIComponent(user.user_id)}`}
        label="Xóa tài khoản bệnh nhân"
        confirmLabel={`Xác nhận xóa tài khoản bệnh nhân #${user.user_id} (chỉ xóa được khi chưa từng đăng nhập và chưa phát sinh hồ sơ)?`}
        onDeleted={reload}
      />
    )}
  </div>
}

export function PatientUsersPanel({ refreshKey = 0, onChanged }) {
  const { session } = useSession()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const pageSizeId = useId()
  const canRead = hasAllowedAction(session?.user, 'accounts.read')
  const state = useResource(`/admin/users?user_type=patient&page=${page}&limit=${limit}`, { enabled: canRead, refreshKey })
  if (!canRead) return null

  const patients = Array.isArray(state.data) ? state.data : []
  const total = Number.isFinite(state.data?.total) ? state.data.total : null
  const reloadAll = () => {
    state.retry()
    onChanged?.()
  }

  return <section aria-label="Tài khoản bệnh nhân">
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
      <h2>Tài khoản bệnh nhân</h2>
      <label htmlFor={pageSizeId} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', margin: 0, fontSize: '0.84rem' }}>
        <span>Hiển thị</span>
        <select
          id={pageSizeId}
          value={String(limit)}
          onChange={(event) => {
            setLimit(Number(event.target.value))
            setPage(1)
          }}
          style={{ width: 'auto', minWidth: '5.5rem', marginTop: 0 }}
        >
          <option value="10">10 dòng</option>
          <option value="20">20 dòng</option>
          <option value="50">50 dòng</option>
        </select>
      </label>
    </div>
    <ResourceState {...state} />
    {!state.loading && !state.error && <>
      <DataTable
        title="Tài khoản bệnh nhân"
        items={patients}
        idField="user_id"
        rowNumberOffset={(page - 1) * limit}
        columns={[
          ['full_name', 'Họ tên'],
          ['phone', 'Số điện thoại'],
          ['role_display_name', 'Vai trò', { render: (v, row) => v || row.role_name || 'Bệnh nhân' }],
          ['is_active', 'Hoạt động', { render: (v) => (v ? 'Có' : 'Không') }],
        ]}
        renderDetails={(user) => <>
          <PatientUserEditor user={user} reload={reloadAll} />
          <AccountSessionsPanel accountId={user.user_id} />
        </>}
      />
      <Pagination page={page} total={total} limit={limit} title="tài khoản bệnh nhân" onChange={setPage} />
    </>}
  </section>
}
