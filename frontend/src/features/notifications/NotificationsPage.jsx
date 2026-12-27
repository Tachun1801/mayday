import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { dispatchCountersRefresh } from '../../shared/use-workspace-counters.js'
import { Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { canAccessEmr, hasAllowedAction, isAdminRole } from '../auth/session.js'
import { NOTIFICATION_TYPES, nextPageAfterNotificationAction, notificationTypeLabel, notificationsPath } from './notifications.js'

function resolveNotificationAction(item, { isPatientView, user }) {
  const rawRecordId = item?.data?.medical_record_id ?? item?.data?.record_id ?? item?.data?.ma_ho_so
  const recordId = rawRecordId && /^[1-9]\d{0,18}$/.test(String(rawRecordId)) ? String(rawRecordId) : null
  const typeCode = String(item?.type || '')

  if (isPatientView) {
    if (typeCode === 'NHAC_NHAT_KY' || typeCode === 'NHAC_CHAM_DIEM' || /nhat_ky|uas/i.test(typeCode)) {
      return {
        to: recordId ? `/portal/uas?record=${encodeURIComponent(recordId)}` : '/portal/uas',
        label: 'Mở nhật ký UAS →',
      }
    }
    if (recordId) {
      return {
        to: `/portal/records/${encodeURIComponent(recordId)}`,
        label: `Xem hồ sơ #${recordId} →`,
      }
    }
    return null
  }

  if (recordId && !isAdminRole(user) && hasAllowedAction(user, 'records.read')) {
    const useEmr = canAccessEmr(user)
    return {
      to: useEmr ? `/emr/${encodeURIComponent(recordId)}` : `/medical-records/${encodeURIComponent(recordId)}`,
      label: useEmr ? `Mở bàn khám EMR #${recordId} →` : `Xem hồ sơ #${recordId} →`,
    }
  }
  return null
}

export function NotificationsPage({
  initialData = null,
}) {
  const { session, signOut } = useSession()
  const location = useLocation()
  const id = useId()
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [type, setType] = useState('')
  const [revision, setRevision] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState('')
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

  const isPatientView = location.pathname.startsWith('/portal') || (!session?.user?.staff_id && Boolean(session?.user?.patient_id))
  const path = notificationsPath({ page, limit: 20, unreadOnly, type })
  const resource = useResource(path, { enabled: !initialData && Boolean(session?.token), refreshKey: revision })
  const state = initialData
    ? { loading: false, error: '', data: initialData }
    : resource
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  const total = Number(state.data?.total || 0)
  const unreadCount = Number(state.data?.unread_count || 0)

  useEffect(() => {
    if (!initialData && !state.loading && !state.error && page > 1 && items.length === 0) {
      const timer = setTimeout(() => setPage((p) => Math.max(1, p - 1)), 0)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [initialData, state.loading, state.error, page, items.length])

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
      dispatchCountersRefresh()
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
        {type || unreadOnly ? `Tổng chưa đọc: ${unreadCount} · Khớp bộ lọc: ${total}` : `Chưa đọc: ${unreadCount} / Tổng: ${total}`}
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
      <button type="button" className="secondary" disabled={Boolean(busyId) || unreadCount === 0} onClick={() => runAction('all', '/notifications/read-all', 'PUT', 'Đã đánh dấu đọc tất cả thông báo.', () => setPage((p) => nextPageAfterNotificationAction({ page: p, itemCount: items.length, action: 'read-all', unreadOnly })))}>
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
            {items.map((item) => {
              const actionLink = resolveNotificationAction(item, { isPatientView, user: session?.user })
              const stopList = Array.isArray(item?.data?.stop_instructions) ? item.data.stop_instructions : []
              return (
                <li key={item.id} className={item.is_read ? '' : 'unread-item'}>
                  <div>
                    <strong>{item.title}</strong> ({notificationTypeLabel(item.type)}) — <span className={`badge ${item.is_read ? 'badge-neutral' : 'badge-in-progress'}`}>{item.is_read ? 'Đã đọc' : 'Chưa đọc'}</span>
                    {item.content && <p style={{ margin: '0.35rem 0' }}>{item.content}</p>}
                    {stopList.length > 0 && (
                      <div className="emr-alert emr-alert--warn" style={{ margin: '0.4rem 0', padding: '0.45rem 0.65rem' }}>
                        <strong>⚠ Chỉ dẫn ngừng thuốc trước tái khám / xét nghiệm:</strong>
                        <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.1rem', fontSize: '0.84rem' }}>
                          {stopList.map((stop, idx) => (
                            <li key={idx}>
                              <strong>{stop.thuoc_can_ngung || 'Thuốc điều trị'}</strong>
                              {stop.thoi_gian_ngung_ngay != null ? ` — ngừng trước ${stop.thoi_gian_ngung_ngay} ngày` : ''}
                              {stop.ngung_tu_ngay ? ` (từ ${stop.ngung_tu_ngay})` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <small>Tạo lúc: {showValue(item.created_at)}</small>
                  </div>
                  <div className="confirm-actions-row">
                    {actionLink && (
                      <Link className="button-link" to={actionLink.to}>
                        {actionLink.label}
                      </Link>
                    )}
                    {!item.is_read && (
                      <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => runAction(`read:${item.id}`, `/notifications/${encodeURIComponent(item.id)}/read`, 'PUT', 'Đã đánh dấu đã đọc.', () => setPage((p) => nextPageAfterNotificationAction({ page: p, itemCount: items.length, action: 'read', unreadOnly })))}>
                        Đánh dấu đã đọc
                      </button>
                    )}
                    {confirmDeleteId === String(item.id) ? (
                      <>
                        <button type="button" className="danger" disabled={Boolean(busyId)} onClick={() => runAction(`del:${item.id}`, `/notifications/${encodeURIComponent(item.id)}`, 'DELETE', 'Đã xóa thông báo.', () => { setConfirmDeleteId(''); setPage((p) => nextPageAfterNotificationAction({ page: p, itemCount: items.length, action: 'delete', unreadOnly })) })}>
                          Xác nhận xóa
                        </button>
                        <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => setConfirmDeleteId('')}>
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button type="button" className="danger-outline" disabled={Boolean(busyId)} onClick={() => setConfirmDeleteId(String(item.id))}>
                        Xóa
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <Pagination page={page} limit={20} total={total} onChange={setPage} title="thông báo" />
        </>
      )
    )}
  </section>
}
