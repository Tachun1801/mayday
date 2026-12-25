import { useEffect, useRef, useState } from 'react'
import { requestApi } from '../api/business.js'
import { useSession } from '../../features/auth/context.js'

export function ConfirmDeleteButton({ path, label, confirmLabel, onDeleted }) {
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

  async function execute() {
    if (pending || !session?.token) return
    const expectedSessionId = session.id
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError('')
    setNotice('')
    try {
      await requestApi(path, { method: 'DELETE', token: session.token, signal: controller.signal })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setConfirming(false)
      try {
        await onDeleted?.()
      } catch {
        if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) {
          setNotice('Đã xóa thành công nhưng chưa tự làm mới danh sách. Vui lòng tải lại mục này.')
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
      <div role="status" className="confirm-inline-box">
        <span>{confirmLabel}</span>
        <div className="confirm-actions-row">
          <button type="button" className="danger" disabled={pending} onClick={execute}>{pending ? 'Đang xóa…' : 'Xác nhận xóa'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(false)}>Hủy</button>
        </div>
      </div>
    ) : (
      <button type="button" className="danger-outline" disabled={pending} onClick={() => setConfirming(true)}>{label}</button>
    )}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}
