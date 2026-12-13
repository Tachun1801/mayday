import { useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useSession } from '../auth/context.js'
import { canCancelRecord } from './record-workflow.js'

export function RecordCancelAction({ record, onCancelled }) {
  const { session, signOut } = useSession()
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  if (record?.trang_thai === 'cancelled') return <p role="status">Hồ sơ đã hủy.</p>
  if (!canCancelRecord(session?.user, record)) return null

  async function executeCancel() {
    if (pending || !session?.token) return
    const expectedSessionId = session.id
    setPending(true)
    setError('')
    try {
      await requestApi(`/medical_records/${encodeURIComponent(record.ma_ho_so)}/status`, {
        method: 'PATCH',
        token: session.token,
        data: { status: 'cancelled' },
      })
      setConfirming(false)
      onCancelled?.()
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
        <span>Xác nhận hủy hồ sơ #{record.ma_ho_so}? Sau khi hủy hồ sơ sẽ chuyển sang chỉ đọc. </span>
        <button type="button" disabled={pending} onClick={executeCancel}>{pending ? 'Đang hủy…' : 'Xác nhận hủy hồ sơ'}</button>
        <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(false)}>Không hủy</button>
      </div>
    ) : (
      <button type="button" className="secondary" disabled={pending} onClick={() => setConfirming(true)}>Hủy hồ sơ</button>
    )}
    {error && <p role="alert" className="error">{error}</p>}
  </div>
}
