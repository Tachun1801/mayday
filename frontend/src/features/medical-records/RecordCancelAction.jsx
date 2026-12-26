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

export function AdminRecordCancelByIdForm({ initialRecordId = '', onCancelled }) {
  const { session, signOut } = useSession()
  const id = useId()
  const sanitizedInitial = typeof initialRecordId === 'string' || typeof initialRecordId === 'number'
    ? String(initialRecordId).replace(/[^0-9]/g, '')
    : ''
  const [recordId, setRecordId] = useState(sanitizedInitial)
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)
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

  const allowed = Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'accounts.write'))
  if (!allowed) return null

  function requestConfirmation(event) {
    event.preventDefault()
    const normalizedId = recordId.trim()
    if (!/^[1-9][0-9]*$/.test(normalizedId)) {
      setError('Vui lòng nhập mã hồ sơ là số nguyên dương hợp lệ.')
      setConfirming(false)
      return
    }
    setError('')
    setNotice('')
    setConfirming(true)
  }

  async function executeCancel() {
    const normalizedId = recordId.trim()
    if (pending || !session?.token || !/^[1-9][0-9]*$/.test(normalizedId)) return
    const expectedSessionId = session.id
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    const trimmedReason = reason.trim()
    try {
      await requestApi(`/medical_records/${encodeURIComponent(normalizedId)}`, {
        method: 'DELETE',
        token: session.token,
        signal: controller.signal,
        data: trimmedReason ? { reason: trimmedReason } : {},
      })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setConfirming(false)
      setRecordId('')
      setReason('')
      setNotice(`Đã hủy hồ sơ #${normalizedId} thành công.`)
      try {
        await onCancelled?.(normalizedId)
      } catch {
        // Keep primary cancel confirmation visible even if an optional callback fails.
      }
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setConfirming(false)
      if (failure.status === 404) {
        setError(`Không tìm thấy hồ sơ #${normalizedId}. Vui lòng kiểm tra lại mã hồ sơ.`)
      } else if (failure.status === 409) {
        setError(`Không thể hủy hồ sơ #${normalizedId}: hồ sơ đã hoàn tất hoặc đã được hủy trước đó.`)
      } else {
        setError(failure.message || 'Chưa thể hủy hồ sơ lúc này.')
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setPending(false)
    }
  }

  return (
    <form className="intake-form" onSubmit={requestConfirmation} aria-busy={pending}>
      <fieldset disabled={pending}>
        <legend>Hủy hồ sơ tạo nhầm theo mã hồ sơ</legend>
        <label htmlFor={`${id}-record-id`}>Mã hồ sơ cần hủy
          <input
            id={`${id}-record-id`}
            name="medical_record_id"
            required
            inputMode="numeric"
            pattern="[1-9][0-9]*"
            value={recordId}
            onChange={(e) => {
              setRecordId(e.target.value.replace(/[^0-9]/g, ''))
              setConfirming(false)
              setError('')
            }}
            placeholder="VD: 123"
          />
        </label>
        <label htmlFor={`${id}-reason`}>Lý do hủy (tùy chọn)
          <input
            id={`${id}-reason`}
            name="reason"
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="VD: Tạo nhầm hồ sơ"
          />
        </label>
        {confirming ? (
          <div role="status" className="confirm-inline-box">
            <p style={{ margin: 0 }}>
              Xác nhận hủy hồ sơ #{recordId.trim()}? Hồ sơ sẽ chuyển sang trạng thái đã hủy (lưu trữ chỉ đọc, không xóa vật lý).
            </p>
            <div className="confirm-actions-row">
              <button type="button" className="danger" disabled={pending} onClick={executeCancel}>
                {pending ? 'Đang hủy…' : `Xác nhận hủy hồ sơ #${recordId.trim()}`}
              </button>
              <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(false)}>
                Không hủy
              </button>
            </div>
          </div>
        ) : (
          <button type="submit" className="danger-outline" disabled={pending}>
            Hủy hồ sơ theo mã
          </button>
        )}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}
