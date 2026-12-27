import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { formatDeviceLabel, showValue } from '../../shared/ui/format-value.js'
import { useSession } from './context.js'

export function OwnSessionsPanel({ initialData = null }) {
  const { session, signOut } = useSession()
  const navigate = useNavigate()
  const [revision, setRevision] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const resource = useResource('/auth/sessions', { enabled: !initialData && Boolean(session?.token), refreshKey: revision })
  const state = initialData ? { loading: false, error: '', data: initialData } : resource
  const items = Array.isArray(state.data?.items) ? state.data.items : []

  async function handleRevoke(sessionId) {
    if (busyId || !session?.token) return
    const expectedSessionId = session.id
    setBusyId(String(sessionId))
    setError('')
    setNotice('')
    try {
      const res = await requestApi(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        token: session.token,
        webSession: true,
      })
      if (res?.signed_out_current) {
        signOut(expectedSessionId)
        navigate('/login', { replace: true, state: { notice: 'Bạn đã đăng xuất phiên hiện tại.' } })
        return
      }
      setConfirmId('')
      setNotice(`Đã thu hồi phiên đăng nhập #${sessionId}.`)
      setRevision((v) => v + 1)
    } catch (failure) {
      if (failure.status === 401) signOut(expectedSessionId)
      else setError(failure.message || 'Không thể thu hồi phiên đăng nhập.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="clinical-detail" aria-label="Phiên đăng nhập đang hoạt động" style={{ marginTop: '1.25rem' }}>
      <div className="page-header-row" style={{ marginBottom: '0.5rem' }}>
        <h2 style={{ margin: 0 }}>Phiên đăng nhập đang hoạt động</h2>
        {!initialData && (
          <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => setRevision((v) => v + 1)}>
            Làm mới
          </button>
        )}
      </div>
      <p className="field-hint">Kiểm tra các thiết bị đang đăng nhập tài khoản của bạn và thu hồi ngay nếu phát hiện phiên lạ.</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <ResourceState {...state} />
      {!state.loading && !state.error && (
        items.length === 0 ? <p role="status">Không có phiên đăng nhập nào đang hoạt động.</p> : (
          <ul className="card-list">
            {items.map((item) => {
              const sid = String(item.session_id ?? item.id ?? '')
              const sessionIp = item.last_ip || item.ip_address
              return (
                <li key={sid}>
                  <div>
                    <strong>{formatDeviceLabel(item.device_label || item.user_agent || item.device_name || (item.platform === 'WEB' ? 'Trình duyệt Web' : item.platform === 'ANDROID' ? 'Ứng dụng Android' : item.platform === 'IOS' ? 'Ứng dụng iOS' : item.platform))}</strong>{' '}
                    {item.is_current && <span className="badge badge-completed">Phiên hiện tại</span>}
                    <div className="field-hint">
                      Mã phiên: #{sid} · Đăng nhập: {showValue(item.created_at || item.thoi_diem_tao)}
                      {sessionIp ? ` · IP: ${sessionIp}` : ''}
                    </div>
                  </div>
                  <div className="confirm-actions-row">
                    {confirmId === sid ? (
                      <>
                        <button type="button" className="danger" disabled={Boolean(busyId)} onClick={() => handleRevoke(sid)}>
                          {busyId === sid ? 'Đang thu hồi…' : 'Xác nhận đăng xuất'}
                        </button>
                        <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => setConfirmId('')}>
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button type="button" className="danger-outline" disabled={Boolean(busyId)} onClick={() => setConfirmId(sid)}>
                        Đăng xuất phiên này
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

export function NotificationDevicesPanel({ initialData = null }) {
  const { session, signOut } = useSession()
  const id = useId()
  const [revision, setRevision] = useState(0)
  const [busyId, setBusyId] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [registering, setRegistering] = useState(false)
  const [tokenInput, setTokenInput] = useState('')
  const [platform, setPlatform] = useState('WEB')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const resource = useResource('/notifications/devices', { enabled: !initialData && Boolean(session?.token), refreshKey: revision })
  const state = initialData ? { loading: false, error: '', data: initialData } : resource
  const items = Array.isArray(state.data?.items) ? state.data.items : []

  async function handleDeactivate(deviceId) {
    if (busyId || !session?.token) return
    const expectedSessionId = session.id
    setBusyId(String(deviceId))
    setError('')
    setNotice('')
    try {
      await requestApi(`/notifications/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        token: session.token,
      })
      setConfirmId('')
      setNotice(`Đã tắt thiết bị nhận thông báo #${deviceId}.`)
      setRevision((v) => v + 1)
    } catch (failure) {
      if (failure.status === 401) signOut(expectedSessionId)
      else setError(failure.message || 'Không thể tắt thiết bị thông báo.')
    } finally {
      setBusyId('')
    }
  }

  async function handleRegister(event) {
    event.preventDefault()
    if (registering || !session?.token) return
    const trimmed = tokenInput.trim()
    if (!trimmed) {
      setError('Vui lòng nhập mã token thiết bị nhận thông báo.')
      return
    }
    const expectedSessionId = session.id
    setRegistering(true)
    setError('')
    setNotice('')
    try {
      await requestApi('/notifications/register_token', {
        method: 'POST',
        token: session.token,
        data: {
          fcm_token: trimmed,
          platform,
          provider: platform === 'WEB' ? 'WEB_PUSH' : 'FCM',
        },
      })
      setTokenInput('')
      setNotice('Đã đăng ký thiết bị nhận thông báo.')
      setRevision((v) => v + 1)
    } catch (failure) {
      if (failure.status === 401) signOut(expectedSessionId)
      else setError(failure.message || 'Không thể đăng ký thiết bị thông báo.')
    } finally {
      setRegistering(false)
    }
  }

  return (
    <section className="clinical-detail" aria-label="Thiết bị nhận thông báo đẩy" style={{ marginTop: '1.25rem' }}>
      <div className="page-header-row" style={{ marginBottom: '0.5rem' }}>
        <h2 style={{ margin: 0 }}>Thiết bị nhận thông báo đẩy</h2>
        {!initialData && (
          <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => setRevision((v) => v + 1)}>
            Làm mới
          </button>
        )}
      </div>
      <p className="field-hint">Quản lý các thiết bị đã đăng ký nhận thông báo từ DrMayDay.</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <ResourceState {...state} />
      {!state.loading && !state.error && (
        items.length === 0 ? <p role="status">Chưa có thiết bị nhận thông báo nào đang hoạt động.</p> : (
          <ul className="card-list">
            {items.map((item) => {
              const devId = String(item.device_id ?? item.id ?? '')
              return (
                <li key={devId}>
                  <div>
                    <strong>{item.platform || 'WEB'} · {item.provider || 'FCM'}</strong>{' '}
                    <code className="code-tag">{item.token_preview || '***'}</code>
                    <div className="field-hint">Mã thiết bị: #{devId}{item.app_code ? ` · Ứng dụng: ${item.app_code}` : ''}</div>
                  </div>
                  <div className="confirm-actions-row">
                    {confirmId === devId ? (
                      <>
                        <button type="button" className="danger" disabled={Boolean(busyId)} onClick={() => handleDeactivate(devId)}>
                          {busyId === devId ? 'Đang tắt…' : 'Xác nhận tắt'}
                        </button>
                        <button type="button" className="secondary" disabled={Boolean(busyId)} onClick={() => setConfirmId('')}>
                          Hủy
                        </button>
                      </>
                    ) : (
                      <button type="button" className="danger-outline" disabled={Boolean(busyId)} onClick={() => setConfirmId(devId)}>
                        Tắt thiết bị
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )
      )}
      <details style={{ marginTop: '0.75rem' }}>
        <summary>Đăng ký thiết bị nhận thông báo thủ công</summary>
        <form onSubmit={handleRegister} className="intake-form" style={{ marginTop: '0.6rem' }} noValidate>
          <fieldset disabled={registering}>
            <legend>Thông tin token thiết bị</legend>
            <label htmlFor={`${id}-platform`}>Nền tảng
              <select id={`${id}-platform`} value={platform} onChange={(e) => setPlatform(e.target.value)}>
                <option value="WEB">Web (trình duyệt)</option>
                <option value="ANDROID">Android</option>
                <option value="IOS">iOS</option>
              </select>
            </label>
            <label htmlFor={`${id}-token`}>Mã token thiết bị (FCM / Web Push)
              <input
                id={`${id}-token`}
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Dán mã token thiết bị..."
                maxLength={512}
              />
            </label>
            <button type="submit">{registering ? 'Đang đăng ký…' : 'Đăng ký thiết bị'}</button>
          </fieldset>
        </form>
      </details>
    </section>
  )
}
