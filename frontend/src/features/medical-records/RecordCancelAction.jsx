import { useEffect, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useSession } from '../auth/context.js'
import { canCancelRecord } from './record-workflow.js'

export function RecordCancelAction({ record, onCancelled }) {
  const { session, signOut } = useSession()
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

  if (!canCancelRecord(session?.user, record)) return null

  async function executeCancel() {
    if (pending || !session?.token) return
    const expectedSessionId = session.id
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    try {
      await requestApi(`/medical_records/${encodeURIComponent(record.ma_ho_so)}/status`, {
        method: 'PATCH',
        token: session.token,
        signal: controller.signal,
        data: { status: 'cancelled' },
      })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setConfirming(false)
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

  return <div>
    {confirming ? (
      <div role="status">
        <span>Xác nhận hủy hồ sơ #{record.ma_ho_so}? Sau khi hủy hồ sơ sẽ chuyển sang chỉ đọc. </span>
        <button type="button" className="danger" disabled={pending} onClick={executeCancel}>{pending ? 'Đang hủy…' : 'Xác nhận hủy hồ sơ'}</button>
        <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(false)}>Không hủy</button>
      </div>
    ) : (
      <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(true)}>Hủy hồ sơ</button>
    )}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}
