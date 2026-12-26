import { useEffect, useId, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { buildLabRequestPayload, labPriorityLabel, labStatusLabel } from './lab-requests.js'

export function LabRequestsPanel({ recordId, visitId = null, recordType = '', writable = false, onChanged = null }) {
  const { session, signOut } = useSession()
  const id = useId()
  const canReadLabs = Boolean(session?.token && hasAllowedAction(session?.user, 'labs.read'))
  const [revision, setRevision] = useState(0)
  const [selectedCodes, setSelectedCodes] = useState([])
  const [priority, setPriority] = useState('THUONG')
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [linkResultIds, setLinkResultIds] = useState({})
  const [confirmKey, setConfirmKey] = useState('')
  const [busy, setBusy] = useState(false)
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

  const resultsPath = recordId ? `/lab-results/${encodeURIComponent(recordId)}` : ''
  const catalogPath = writable && recordType ? `/lab-requests/catalog?scope=${encodeURIComponent(recordType)}` : '/lab-requests/catalog'
  const labState = useResource(resultsPath, { enabled: Boolean(canReadLabs && resultsPath), refreshKey: revision })
  const catalogState = useResource(catalogPath, { enabled: Boolean(canReadLabs && writable) })
  if (!canReadLabs) return null

  const requests = Array.isArray(labState.data?.requests) ? labState.data.requests : []
  const results = Array.isArray(labState.data?.results) ? labState.data.results : []
  const catalogItems = Array.isArray(catalogState.data?.items) ? catalogState.data.items : []

  function toggleCode(code) {
    setSelectedCodes((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]))
  }

  async function runMutation(path, method, data, successMessage, onDone) {
    if (busy || !session?.token) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const result = await requestApi(path, { method, token: session.token, signal: controller.signal, data })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      const finalMsg = typeof successMessage === 'function' ? successMessage(result) : successMessage
      setNotice(finalMsg)
      setConfirmKey('')
      onDone?.(result)
      setRevision((value) => value + 1)
      onChanged?.()
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setActionError(failure.message)
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setBusy(false)
    }
  }

  function submitOrder(event) {
    event.preventDefault()
    let payload
    try {
      payload = buildLabRequestPayload({ recordId, visitId, codes: selectedCodes, priority, reason, note })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation('/lab-requests', 'POST', payload, 'Đã tạo phiếu chỉ định cận lâm sàng.', () => {
      setSelectedCodes([])
      setPriority('THUONG')
      setReason('')
      setNote('')
    })
  }

  return <section>
    <h2>Phiếu chỉ định cận lâm sàng</h2>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert" className="error">{actionError}</p>}
    {writable && (
      <form onSubmit={submitOrder} className="intake-form" aria-busy={busy}>
        <fieldset disabled={busy}>
          <legend>Tạo phiếu chỉ định mới</legend>
          <ResourceState {...catalogState} />
          {!catalogState.loading && !catalogState.error && (
            <div className="lab-checkbox-grid">
              {catalogItems.map((item) => (
                <label key={item.code}>
                  <input type="checkbox" name="lab_code" value={item.code} checked={selectedCodes.includes(item.code)} onChange={() => toggleCode(item.code)} />
                  {' '}{item.name}
                </label>
              ))}
            </div>
          )}
          <label htmlFor={`${id}-priority`}>Mức độ ưu tiên
            <select id={`${id}-priority`} name="priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="THUONG">Thường</option>
              <option value="KHAN">Khẩn</option>
            </select>
          </label>
          <label htmlFor={`${id}-reason`}>Lý do chỉ định (tùy chọn)
            <input id={`${id}-reason`} name="reason" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <label htmlFor={`${id}-note`}>Ghi chú (tùy chọn)
            <input id={`${id}-note`} name="note" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button type="submit" disabled={busy || selectedCodes.length === 0}>{busy ? 'Đang tạo phiếu…' : 'Tạo phiếu chỉ định'}</button>
        </fieldset>
      </form>
    )}
    <ResourceState {...labState} />
    {!labState.loading && !labState.error && (
      requests.length === 0 ? <p>Chưa có phiếu chỉ định cận lâm sàng nào.</p> : (
        <ul className="card-list">
          {requests.map((req) => {
            const reqBadgeClass = req.status === 'HUY'
              ? 'badge-cancelled'
              : ['HOAN_THANH', 'HOAN_TAT', 'CO_KET_QUA'].includes(req.status)
                ? 'badge-completed'
                : req.status === 'MOT_PHAN'
                  ? 'badge-in-progress'
                  : 'badge-draft'
            return (
            <li key={req.lab_request_id} style={{ display: 'grid', gap: '0.65rem' }}>
              <div>
                <strong>Phiếu #{req.lab_request_id}</strong> — {labPriorityLabel(req.priority)} — <span className={`badge ${reqBadgeClass}`}>{labStatusLabel(req.status)}</span>
                <small> (Chỉ định lúc: {showValue(req.ordered_at)})</small>
                {req.reason && <p>Lý do: {req.reason}</p>}
                {req.note && <p>Ghi chú: {req.note}</p>}
                {req.status === 'HUY' && (req.cancelled_by_name || req.cancel_reason || req.cancelled_at) && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--dm-danger)', margin: '0.2rem 0 0' }}>
                    Vết hủy phiếu:{' '}
                    {req.cancelled_by_name ? `Người hủy: ${req.cancelled_by_name}` : 'Đã hủy'}
                    {req.cancelled_at ? ` · Lúc: ${showValue(req.cancelled_at)}` : ''}
                    {req.cancel_reason ? ` · Lý do: ${req.cancel_reason}` : ''}
                  </p>
                )}
              </div>
              <ul className="card-list" style={{ margin: 0 }}>
                {(req.items || []).map((item) => {
                  const activeItemCount = (req.items || []).filter((entry) => entry.status !== 'HUY').length
                  const itemConfirm = `cancel-item:${req.lab_request_id}:${item.code}`
                  return <li key={item.id}>
                    {item.name || item.code} — <strong>{labStatusLabel(item.status)}</strong>
                    {item.result_id && <span> · Kết quả #{item.result_id}</span>}
                    {writable && item.status === 'CHO_KET_QUA' && req.status !== 'HUY' && activeItemCount > 1 && (
                      confirmKey === itemConfirm ? (
                        <> {' '}
                          <button type="button" className="danger" disabled={busy} onClick={() => runMutation(`/lab-requests/${encodeURIComponent(req.lab_request_id)}/items/${encodeURIComponent(item.code)}/cancel`, 'PATCH', {}, `Đã hủy mục ${item.name || item.code}.`)}>Xác nhận hủy mục</button>{' '}
                          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Đóng</button>
                        </>
                      ) : (
                        <> {' '}
                          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey(itemConfirm)}>Hủy mục</button>
                        </>
                      )
                    )}
                  </li>
                })}
              </ul>
              {writable && ['CHO_KET_QUA', 'MOT_PHAN'].includes(req.status) && (
                <div>
                  {results.length > 0 && (
                    <div>
                      <label htmlFor={`${id}-res-${req.lab_request_id}`}>Gắn kết quả đã nhập
                        <select id={`${id}-res-${req.lab_request_id}`} value={linkResultIds[req.lab_request_id] || ''} onChange={(e) => setLinkResultIds((prev) => ({ ...prev, [req.lab_request_id]: e.target.value }))}>
                          <option value="">-- Chọn phiếu kết quả --</option>
                          {results.map((r) => <option key={r.id} value={r.id}>Kết quả #{r.id} (Phiên #{r.visit_id})</option>)}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy || !linkResultIds[req.lab_request_id]}
                        onClick={() => runMutation(
                          `/lab-requests/${encodeURIComponent(req.lab_request_id)}/link-result`,
                          'POST',
                          { result_id: linkResultIds[req.lab_request_id] },
                          (res) => (res?.linked_items === 0 ? 'Không có mục chờ kết quả nào được cập nhật.' : 'Đã gắn kết quả vào phiếu chỉ định.'),
                          () => setLinkResultIds((prev) => ({ ...prev, [req.lab_request_id]: '' })),
                        )}
                      >
                        Gắn kết quả
                      </button>
                    </div>
                  )}
                  {req.status === 'CHO_KET_QUA' && (
                    confirmKey === `cancel-req:${req.lab_request_id}` ? (
                      <>
                        <button type="button" className="danger" disabled={busy} onClick={() => runMutation(`/lab-requests/${encodeURIComponent(req.lab_request_id)}/cancel`, 'PATCH', {}, `Đã hủy phiếu chỉ định #${req.lab_request_id}.`)}>
                          Xác nhận hủy phiếu
                        </button>{' '}
                        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Đóng</button>
                      </>
                    ) : (
                      <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey(`cancel-req:${req.lab_request_id}`)}>
                        Hủy cả phiếu chỉ định
                      </button>
                    )
                  )}
                </div>
              )}
            </li>
            )
          })}
        </ul>
      )
    )}
  </section>
}
