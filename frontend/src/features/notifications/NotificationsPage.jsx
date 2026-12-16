import { useEffect, useId, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { NOTIFICATION_TYPES, notificationTypeLabel, notificationsPath } from './notifications.js'

export function NotificationsPage() {
  const { session, signOut } = useSession()
  const id = useId()
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [type, setType] = useState('')
  const [revision, setRevision] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)

  useEffect(() => {
    sessionRef.current = session
  }, [session])

  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  const path = notificationsPath({ page, limit: 20, unreadOnly, type })
  const state = useResource(path, { enabled: Boolean(session?.token), refreshKey: revision })
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)
  const unreadCount = Number(state.data?.unread_count || 0)

  async function runAction(key, apiPath, method, successMessage, onDone) {
    if (busyId || !session?.token) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusyId(key)
    setActionError('')
    setNotice('')
    try {
      await requestApi(apiPath, { method, token: session.token, signal: controller.signal, data: method === 'PUT' ? {} : undefined })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setNotice(successMessage)
      onDone?.()
      setRevision((value) => value + 1)
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setActionError(failure.message)
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setBusyId('')
    }
  }

  return <section>
    <div className="page-header-row">
      <h1>Hộp thông báo</h1>
      <span className={`badge ${unreadCount > 0 ? 'badge-in-progress' : 'badge-completed'} tabular-nums`}>
        Chưa đọc: {unreadCount} / Tổng: {total}
      </span>
    </div>
    <div className="filters">
      <label htmlFor={`${id}-type`}>Loại thông báo
        <select id={`${id}-type`} name="type" value={type} onChange={(e) => { setType(e.target.value); setPage(1) }}>
          <option value="">Tất cả</option>
          {NOTIFICATION_TYPES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>
      <label htmlFor={`${id}-unread`}>
        <input id={`${id}-unread`} name="unread_only" type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1) }} />
        Chỉ hiện chưa đọc
      </label>
      <button type="button" className="secondary" disabled={Boolean(busyId) || (unreadCount === 0 && !type)} onClick={() => runAction('all', '/notifications/read-all', 'PUT', 'Đã đánh dấu đọc tất cả thông báo.')}>
        {busyId === 'all' ? 'Đang cập nhật…' : 'Đánh dấu đọc tất cả'}
      </button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert" className="error">{actionError}</p>}
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      items.length === 0 ? <p role="status">Chưa có thông báo nào phù hợp bộ lọc.</p> : (
        <>
          <ul className="card-list">
            {items.map((item) => (
              <li key={item.id} className={item.is_read ? '' : 'unread-item'}>
                <div>
                  <strong>{item.title}</strong> ({notificationTypeLabel(item.type)}) — <span className={`badge ${item.is_read ? 'badge-neutral' : 'badge-in-progress'}`}>{item.is_read ? 'Đã đọc' : 'Chưa đọc'}</span>
                  {item.content && <p style={{ margin: '0.35rem 0' }}>{item.content}</p>}
                  <small>Tạo lúc: {showValue(item.created_at)}</small>
                </div>
                <div className="confirm-actions-row">
                  {!item.is_read && (
                    <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => runAction(`read:${item.id}`, `/notifications/${encodeURIComponent(item.id)}/read`, 'PUT', 'Đã đánh dấu đã đọc.')}>
                      Đánh dấu đã đọc
                    </button>
                  )}
                  <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => runAction(`del:${item.id}`, `/notifications/${encodeURIComponent(item.id)}`, 'DELETE', 'Đã xóa thông báo.', () => { if (items.length === 1 && page > 1) setPage((p) => Math.max(1, p - 1)) })}>
                    Xóa
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} limit={20} total={total} onChange={setPage} title="thông báo" />
        </>
      )
    )}
  </section>
}
