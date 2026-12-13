import { useState } from 'react'
import { requestApi } from '../api/business.js'
import { useSession } from '../../features/auth/context.js'

export function ConfirmDeleteButton({ path, label, confirmLabel, onDeleted }) {
  const { session, signOut } = useSession()
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function execute() {
    if (pending || !session?.token) return
    const expectedSessionId = session.id
    setPending(true)
    setError('')
    try {
      await requestApi(path, { method: 'DELETE', token: session.token })
      setConfirming(false)
      onDeleted?.()
    } catch (failure) {
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setError(failure.message)
    } finally {
      setPending(false)
    }
  }

  return <div>
    {confirming ? (
      <div role="status">
        <span>{confirmLabel} </span>
        <button type="button" disabled={pending} onClick={execute}>{pending ? 'Đang xóa…' : 'Xác nhận xóa'}</button>
        <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(false)}>Hủy</button>
      </div>
    ) : (
      <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(true)}>{label}</button>
    )}
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}
