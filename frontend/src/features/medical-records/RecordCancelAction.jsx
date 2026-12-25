import { useEffect, useId, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { canCancelRecord } from './record-workflow.js'

export function RecordCancelAction({ record, onCancelled, adminMode = false }) {
  const { session, signOut } = useSession()
  const id = useId()
  const [confirming, setConfirming] = useState(false)
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  const allowed = adminMode
    ? Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'accounts.write') && record && !['completed', 'cancelled'].includes(record.trang_thai))
    : canCancelRecord(session?.user, record)
  if (!allowed) return null

  async function executeCancel() {
    if (pending || !session?.token) return
    const expectedSessionId = session.id
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    const trimmedReason = reason.trim()
    try {
      if (adminMode) {
        await requestApi(`/medical_records/${encodeURIComponent(record.ma_ho_so)}`, {
          method: 'DELETE',
          token: session.token,
          signal: controller.signal,
          data: trimmedReason ? { reason: trimmedReason } : {},
        })
      } else {
        await requestApi(`/medical_records/${encodeURIComponent(record.ma_ho_so)}/status`, {
          method: 'PATCH',
          token: session.token,
          signal: controller.signal,
          data: trimmedReason ? { status: 'cancelled', reason: trimmedReason } : { status: 'cancelled' },
        })
      }
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setConfirming(false)
      setReason('')
      try {
        await onCancelled?.()
      } catch {
        if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) {
          setNotice('Đã hủy hồ sơ thành công nhưng chưa tự tải lại được dữ liệu. Vui lòng tải lại mục này.')
        }
      }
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

  const triggerLabel = adminMode ? 'Hủy hồ sơ (Quản trị)' : 'Hủy hồ sơ'

  return <div>
    {confirming ? (
      <div role="status" className="confirm-inline-box">
        <p style={{ margin: 0 }}>Xác nhận chuyển hồ sơ #{record.ma_ho_so} sang trạng thái đã hủy (lưu trữ chỉ đọc, không xóa vật lý)?</p>
        <label htmlFor={`${id}-reason`}>Lý do hủy (tùy chọn)
          <input id={`${id}-reason`} name="reason" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Tạo nhầm hồ sơ" />
        </label>
        <div className="confirm-actions-row">
          <button type="button" className="danger" disabled={pending} onClick={executeCancel}>{pending ? 'Đang hủy…' : 'Xác nhận hủy hồ sơ'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(false)}>Không hủy</button>
        </div>
      </div>
    ) : (
      <button type="button" className="danger-outline" disabled={pending} onClick={() => setConfirming(true)}>{triggerLabel}</button>
    )}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}
