import { useEffect, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from './context.js'

export function OwnSessionsCard({ initialSessions = null }) {
  const { session, signOut } = useSession()
  const [revision, setRevision] = useState(0)
  const [confirmId, setConfirmId] = useState(null)
  const [busyId, setBusyId] = useState('')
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

  const resource = useResource('/auth/sessions', {
    enabled: !initialSessions && Boolean(session?.token),
    refreshKey: revision,
  })
  const state = initialSessions
    ? { loading: false, error: '', data: initialSessions }
    : resource

  const raw = state.data
  const items = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw)
      ? raw
      : []

  async function handleRevoke(targetSessionId) {
    if (busyId || !session?.token) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusyId(String(targetSessionId))
    setError('')
    setNotice('')
    try {
      const result = await requestApi(`/auth/sessions/${encodeURIComponent(targetSessionId)}`, {
        method: 'DELETE',
        token: session.token,
        signal: controller.signal,
      })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setConfirmId(null)
      if (result?.signed_out_current === true) {
        signOut(expectedSessionId)
        return
      }
      setNotice(`Đã đăng xuất thiết bị phiên #${targetSessionId}.`)
      setRevision((value) => value + 1)
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      if (failure.status === 403) {
        setError(`${failure.message || 'Không thể thu hồi phiên đăng nhập.'} (Để thoát phiên hiện tại khi hệ thống đang khóa ghi, hãy dùng nút Đăng xuất ở thanh điều hướng.)`)
      } else {
        setError(failure.message || 'Không thể thu hồi phiên đăng nhập.')
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) {
        setBusyId('')
      }
    }
  }

  return (
    <section className="emr-card" aria-label="Thiết bị và phiên đăng nhập của tôi" style={{ marginTop: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Thiết bị &amp; Phiên đăng nhập của tôi</h2>
          <p className="field-hint" style={{ margin: '0.2rem 0 0' }}>
            Kiểm tra các thiết bị đang giữ phiên hiệu lực và chủ động thu hồi nếu nghi ngờ lộ hoặc mất thiết bị.
          </p>
        </div>
        <span className="badge badge-neutral tabular-nums">{items.length} phiên hiệu lực</span>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <ResourceState {...state} />
      {!state.loading && !state.error && (
        items.length === 0 ? (
          <p role="status" style={{ fontSize: '0.85rem', color: 'var(--dm-text-muted)', margin: 0 }}>
            Hiện chưa ghi nhận phiên đăng nhập mở rộng nào đang hiển thị.
          </p>
        ) : (
          <ul className="card-list" style={{ marginTop: '0.5rem' }}>
            {items.map((row) => {
              const sid = String(row.session_id)
              const isCurrent = row.is_current === true
              return (
                <li key={sid}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <strong className="tabular-nums">Phiên #{sid}</strong>
                      {row.platform && <span className="badge badge-neutral">{row.platform}</span>}
                      {isCurrent && <span className="badge badge-in-progress">Phiên hiện tại</span>}
                    </div>
                    <div style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
                      Thiết bị: <strong>{row.device_name || 'Trình duyệt / Thiết bị không đặt tên'}</strong>
                      {' · '}IP gần nhất: <span className="tabular-nums">{row.last_ip || '—'}</span>
                    </div>
                    <small style={{ color: 'var(--dm-text-muted)' }}>
                      Hoạt động cuối: {showValue(row.last_active_at || row.created_at)} · Hết hạn: {showValue(row.expires_at)}
                    </small>
                  </div>
                  <div>
                    {confirmId === sid ? (
                      <div role="status" className="confirm-inline-box">
                        <span>
                          {isCurrent
                            ? 'Thu hồi phiên hiện tại sẽ đăng xuất ngay trên trình duyệt này. Xác nhận?'
                            : `Xác nhận đăng xuất từ xa phiên #${sid}?`}
                        </span>
                        <div className="confirm-actions-row">
                          <button
                            type="button"
                            className="danger"
                            disabled={Boolean(busyId)}
                            onClick={() => handleRevoke(sid)}
                          >
                            {busyId === sid ? 'Đang thu hồi…' : 'Xác nhận thu hồi'}
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            disabled={Boolean(busyId)}
                            onClick={() => setConfirmId(null)}
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="secondary"
                        disabled={Boolean(busyId)}
                        onClick={() => setConfirmId(sid)}
                      >
                        {isCurrent ? 'Thu hồi phiên hiện tại' : 'Thu hồi phiên thiết bị này'}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )
      )}
    </section>
  )
}
