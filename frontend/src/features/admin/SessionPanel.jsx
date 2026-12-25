import { useEffect, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { DataTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { formatDeviceLabel } from '../../shared/ui/format-value.js'
import { useResource } from '../../shared/use-resource.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

export function AccountSessionsPanel({ accountId }) {
  const { session, signOut } = useSession()
  const canRevoke = Boolean(accountId && hasAllowedAction(session?.user, 'sessions.revoke'))
  const basePath = `/admin/users/${encodeURIComponent(accountId || '')}/sessions`
  const state = useResource(basePath, { enabled: canRevoke })
  const [confirmTarget, setConfirmTarget] = useState(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  if (!canRevoke) return null

  async function executeRevoke(targetPath) {
    if (pending || !session?.token) return
    const expectedSessionId = session.id
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    try {
      const data = await requestApi(targetPath, { method: 'DELETE', token: session.token, signal: controller.signal })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setConfirmTarget(null)
      setNotice(`Đã thu hồi ${data?.revoked ?? 0} phiên đăng nhập.`)
      state.retry()
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setError(failure.message)
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setPending(false)
    }
  }

  const items = Array.isArray(state.data) ? state.data : []

  return <section aria-label="Phiên đăng nhập đang hoạt động">
    <h3>Phiên đăng nhập đang hoạt động</h3>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <ResourceState {...state} />
    {!state.loading && !state.error && <>
      {items.length > 0 && (confirmTarget === 'all' ? (
        <div role="status" className="confirm-inline-box">
          <span>Xác nhận thu hồi toàn bộ phiên đang hiệu lực của tài khoản #{accountId}?</span>
          <div className="confirm-actions-row">
            <button type="button" className="danger" disabled={pending} onClick={() => executeRevoke(basePath)}>{pending ? 'Đang thu hồi…' : 'Xác nhận thu hồi tất cả'}</button>
            <button type="button" className="secondary" disabled={pending} onClick={() => setConfirmTarget(null)}>Hủy</button>
          </div>
        </div>
      ) : (
        <button type="button" className="danger-outline" disabled={pending} onClick={() => setConfirmTarget('all')}>Thu hồi tất cả phiên</button>
      ))}
      <DataTable
        title={`Phiên hiệu lực tài khoản ${accountId}`}
        items={items}
        idField="session_id"
        columns={[
          ['session_id', 'Mã phiên'],
          ['platform', 'Nền tảng'],
          ['device_name', 'Thiết bị', { render: (v) => formatDeviceLabel(v) }],
          ['last_ip', 'IP cuối'],
          ['expires_at', 'Hết hạn'],
          ['_action', 'Thao tác', {
            render: (_v, row) => (confirmTarget === row.session_id ? (
              <div className="confirm-actions-row">
                <button type="button" className="danger" disabled={pending} onClick={() => executeRevoke(`${basePath}/${encodeURIComponent(row.session_id)}`)}>
                  {pending ? 'Đang thu hồi…' : 'Xác nhận'}
                </button>
                <button type="button" className="secondary" disabled={pending} onClick={() => setConfirmTarget(null)}>Hủy</button>
              </div>
            ) : (
              <button type="button" className="danger-outline" disabled={pending} onClick={() => setConfirmTarget(row.session_id)}>
                Thu hồi
              </button>
            )),
          }],
        ]}
      />
    </>}
  </section>
}
