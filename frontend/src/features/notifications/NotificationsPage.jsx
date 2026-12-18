import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { dispatchCountersRefresh } from '../../shared/use-workspace-counters.js'
import { Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { DeferredDetails } from '../../shared/ui/DeferredDetails.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { NOTIFICATION_TYPES, notificationTypeLabel, notificationsPath } from './notifications.js'

function resolveNotificationAction(item, isPatientView) {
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

  if (recordId) {
    return {
      to: `/emr/${encodeURIComponent(recordId)}`,
      label: `Mở bàn khám EMR #${recordId} →`,
    }
  }
  return null
}

function PushDevicesSection({ initialDevices = null }) {
  const { session, signOut } = useSession()
  const formId = useId()
  const [devRevision, setDevRevision] = useState(0)
  const [busyKey, setBusyKey] = useState('')
  const [tokenInput, setTokenInput] = useState('')
  const [provider, setProvider] = useState('WEB_PUSH')
  const [platform, setPlatform] = useState('WEB')
  const [devNotice, setDevNotice] = useState('')
  const [devError, setDevError] = useState('')
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)

  useEffect(() => {
    sessionRef.current = session
  }, [session])

  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  const resource = useResource('/notifications/devices', {
    enabled: !initialDevices && Boolean(session?.token),
    refreshKey: devRevision,
  })
  const state = initialDevices
    ? { loading: false, error: '', data: initialDevices }
    : resource
  const devices = Array.isArray(state.data?.items)
    ? state.data.items
    : Array.isArray(state.data)
      ? state.data
      : []

  function fillBrowserSubscriptionToken() {
    const suffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    setProvider('WEB_PUSH')
    setPlatform('WEB')
    setTokenInput(`webpush_drmayday_${suffix}`)
    setDevError('')
  }

  async function handleRegister(event) {
    event.preventDefault()
    const trimmed = tokenInput.trim()
    if (!trimmed) {
      setDevError('Vui lòng nhập hoặc tạo mã token nhận thông báo đẩy.')
      return
    }
    if (busyKey || !session?.token) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusyKey('register')
    setDevError('')
    setDevNotice('')
    try {
      await requestApi('/notifications/register_token', {
        method: 'POST',
        token: session.token,
        signal: controller.signal,
        data: {
          token: trimmed,
          provider,
          platform,
          app_code: 'DRMAYDAY_WEB',
        },
      })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setTokenInput('')
      setDevNotice('Đã đăng ký thiết bị nhận thông báo đẩy.')
      setDevRevision((v) => v + 1)
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setDevError(failure.message || 'Không thể đăng ký thiết bị thông báo.')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setBusyKey('')
    }
  }

  async function handleDeactivate(deviceId) {
    if (busyKey || !session?.token) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusyKey(`off:${deviceId}`)
    setDevError('')
    setDevNotice('')
    try {
      await requestApi(`/notifications/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        token: session.token,
        signal: controller.signal,
      })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setDevNotice(`Đã tắt nhận thông báo đẩy cho thiết bị #${deviceId}.`)
      setDevRevision((v) => v + 1)
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setDevError(failure.message || 'Không thể tắt thiết bị nhận thông báo.')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setBusyKey('')
    }
  }

  return (
    <div style={{ paddingTop: '0.5rem' }}>
      {devNotice && <p role="status">{devNotice}</p>}
      {devError && <p role="alert" className="error">{devError}</p>}
      <ResourceState {...state} />
      {!state.loading && !state.error && (
        devices.length === 0 ? (
          <p style={{ fontSize: '0.84rem', color: 'var(--dm-text-muted)' }}>
            Chưa có thiết bị nhận thông báo đẩy (FCM / APNs / Web Push) nào đang bật trên tài khoản này.
          </p>
        ) : (
          <ul className="card-list" style={{ marginBottom: '0.75rem' }}>
            {devices.map((dev) => (
              <li key={dev.device_id}>
                <div>
                  <strong className="tabular-nums">Thiết bị #{dev.device_id}</strong>
                  {' · '}
                  <span className="badge badge-neutral">{dev.provider || 'FCM'}</span>
                  {dev.platform && <> <span className="badge badge-neutral">{dev.platform}</span></>}
                  <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
                    Ứng dụng: <code>{dev.app_code || 'DRMAYDAY_WEB'}</code> · Mã nhận (đã che): <code>{dev.token_preview || '***'}</code>
                  </div>
                </div>
                <button
                  type="button"
                  className="secondary"
                  disabled={Boolean(busyKey)}
                  onClick={() => handleDeactivate(dev.device_id)}
                >
                  {busyKey === `off:${dev.device_id}` ? 'Đang tắt…' : 'Tắt thông báo thiết bị'}
                </button>
              </li>
            ))}
          </ul>
        )
      )}

      <form onSubmit={handleRegister} className="intake-form" aria-busy={busyKey === 'register'}>
        <fieldset disabled={Boolean(busyKey)}>
          <legend>Đăng ký nhận thông báo đẩy trên thiết bị này</legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
            <label htmlFor={`${formId}-provider`}>Kênh đẩy
              <select id={`${formId}-provider`} value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="WEB_PUSH">WEB_PUSH (Trình duyệt)</option>
                <option value="FCM">FCM (Firebase)</option>
                <option value="APNS">APNS (Apple)</option>
              </select>
            </label>
            <label htmlFor={`${formId}-platform`}>Nền tảng
              <select id={`${formId}-platform`} value={platform} onChange={(e) => setPlatform(e.target.value)}>
                <option value="WEB">WEB</option>
                <option value="ANDROID">ANDROID</option>
                <option value="IOS">IOS</option>
              </select>
            </label>
          </div>
          <label htmlFor={`${formId}-push-token`}>Mã đăng ký thiết bị (Push Token)
            <input
              id={`${formId}-push-token`}
              value={tokenInput}
              maxLength={1024}
              placeholder="Nhập token FCM/Web Push hoặc bấm tạo mã trình duyệt…"
              onChange={(e) => setTokenInput(e.target.value)}
            />
          </label>
          <div className="button-row">
            <button type="button" className="secondary" onClick={fillBrowserSubscriptionToken}>
              Tạo mã Web Push trình duyệt
            </button>
            <button type="submit">
              {busyKey === 'register' ? 'Đang đăng ký…' : 'Đăng ký thiết bị'}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  )
}

export function NotificationsPage({
  initialData = null,
  initialDevices = null,
  defaultDevicesOpen = false,
  showPushDevices = false,
}) {
  const { session, signOut } = useSession()
  const location = useLocation()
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

  const isPatientView = location.pathname.startsWith('/portal') || (!session?.user?.staff_id && Boolean(session?.user?.patient_id))
  const path = notificationsPath({ page, limit: 20, unreadOnly, type })
  const resource = useResource(path, { enabled: !initialData && Boolean(session?.token), refreshKey: revision })
  const state = initialData
    ? { loading: false, error: '', data: initialData }
    : resource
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
            {items.map((item) => {
              const actionLink = resolveNotificationAction(item, isPatientView)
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
                      <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => runAction(`read:${item.id}`, `/notifications/${encodeURIComponent(item.id)}/read`, 'PUT', 'Đã đánh dấu đã đọc.')}>
                        Đánh dấu đã đọc
                      </button>
                    )}
                    <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => runAction(`del:${item.id}`, `/notifications/${encodeURIComponent(item.id)}`, 'DELETE', 'Đã xóa thông báo.', () => { if (items.length === 1 && page > 1) setPage((p) => Math.max(1, p - 1)) })}>
                      Xóa
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          <Pagination page={page} limit={20} total={total} onChange={setPage} title="thông báo" />
        </>
      )
    )}
    {showPushDevices && (
      <div style={{ marginTop: '1.1rem' }}>
        <DeferredDetails
          summary="Thiết bị nhận thông báo đẩy (Push / FCM / Web Push)"
          defaultOpen={defaultDevicesOpen}
        >
          {() => <PushDevicesSection initialDevices={initialDevices} />}
        </DeferredDetails>
      </div>
    )}
  </section>
}
