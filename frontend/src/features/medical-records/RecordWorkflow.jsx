import { useEffect, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useSession } from '../auth/context.js'
import { canActAsTreatingDoctor } from '../auth/session.js'
import { nextRecordAction, validateStatusResponse } from './record-workflow.js'

const VALID_RECORD_STATUSES = new Set(['draft', 'in_progress', 'completed', 'cancelled'])

function isValidReloadedRecord(data, expectedRecordId) {
  return Boolean(
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    String(data.ma_ho_so) === String(expectedRecordId) &&
    VALID_RECORD_STATUSES.has(data.trang_thai),
  )
}

export function RecordWorkflow({ record, onChanged }) {
  const { session, signOut } = useSession()
  const latch = useMutationRecovery(`/medical-records/${record.ma_ho_so}`).forKey('workflow-status')
  const [pending, setPending] = useState(false)
  const [confirmComplete, setConfirmComplete] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)
  const readbackRef = useRef(null)

  useEffect(() => () => {
    const activeWrite = request.current
    if (activeWrite) {
      request.current = null
      if (activeWrite.writeToken) activeWrite.latch.finishUncertain(activeWrite.writeToken)
      activeWrite.controller.abort()
    }
    const activeReadback = readbackRef.current
    if (activeReadback) {
      readbackRef.current = null
      activeReadback.controller.abort()
      activeReadback.latch.invalidateEvidence(activeReadback.token)
    }
  }, [])

  const action = nextRecordAction(record.trang_thai)
  if (record.trang_thai === 'completed') return <p role="status">Hồ sơ đã hoàn tất.</p>
  if (record.trang_thai === 'cancelled') return <p role="status">Hồ sơ đã hủy.</p>
  if (!action || !canActAsTreatingDoctor(session?.user) || record.assigned_to_current_doctor === false) return null
  const isBusy = pending || latch.inFlight
  const requiresReload = latch.locked

  async function submit(event) {
    event.preventDefault()
    if (request.current || isBusy || requiresReload) return
    const form = new FormData(event.currentTarget)
    const instructions = action.status === 'completed' ? String(form.get('instructions') || '').trim() : ''
    const writeToken = latch.reserveWrite({ target: action.status })
    if (!writeToken) return
    const expectedSessionId = session?.id
    const requestToken = session?.token
    const controller = new AbortController()
    request.current = { controller, writeToken, latch }
    setPending(true)
    setError('')
    try {
      let data
      if (action.status === 'completed' && instructions) {
        data = await requestApi(`/medical_records/${encodeURIComponent(record.ma_ho_so)}`, {
          method: 'PUT', token: requestToken, data: { status: 'completed', instructions }, signal: controller.signal,
        })
        if (controller.signal.aborted) return
        validateStatusResponse({ id: data?.medical_record_id, status: data?.status }, record.ma_ho_so, 'completed')
      } else {
        data = await requestApi(`/medical-records/${encodeURIComponent(record.ma_ho_so)}/status`, {
          method: 'PATCH', token: requestToken, data: { status: action.status }, signal: controller.signal,
        })
        if (controller.signal.aborted) return
        validateStatusResponse(data, record.ma_ho_so, action.status)
      }
      request.current = null
      latch.finishSaved(writeToken, { resetForm: false })
      setConfirmComplete(false)
      try {
        await onChanged(action.status)
      } catch {
        latch.markRefreshFailed()
        setError('Đã cập nhật trạng thái nhưng chưa tải lại được hồ sơ. Vui lòng kiểm tra lại dữ liệu.')
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      request.current = null
      if (failure.status === 401) signOut(expectedSessionId)
      else {
        setError(failure.message)
        if (failure.status === 409) latch.finishConflict(writeToken)
        else if (![400, 403, 404, 429].includes(failure.status)) latch.finishUncertain(writeToken)
        else latch.finishRejected(writeToken)
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setPending(false)
      }
    }
  }

  async function handleReload() {
    if (!requiresReload || latch.readbackPending) return
    const controller = new AbortController()
    const token = latch.beginReadback(controller)
    if (!token) return
    readbackRef.current = { controller, token, latch }
    setError('')
    try {
      const refreshed = await onChanged(undefined, { signal: controller.signal })
      if (controller.signal.aborted) {
        latch.reportReadback(token, 'aborted')
        return
      }
      if (!isValidReloadedRecord(refreshed, record.ma_ho_so)) {
        throw new Error('Phản hồi tải lại hồ sơ không hợp lệ.')
      }
      if (!latch.reportReadback(token, 'success')) return
      if (latch.conflict) latch.completeConflict(token)
      else latch.confirmSaved(token, { resetForm: false })
      setError('')
    } catch (failure) {
      if (controller.signal.aborted || failure?.aborted) {
        latch.reportReadback(token, 'aborted')
        return
      }
      latch.reportReadback(token, 'error')
      setError(failure?.message || 'Chưa tải lại được trạng thái hồ sơ.')
    } finally {
      if (readbackRef.current?.controller === controller) {
        readbackRef.current = null
      }
    }
  }

  return <form className="record-workflow" onSubmit={submit} aria-busy={isBusy}>
    <h2>Xử lý hồ sơ</h2>
    {error && <p role="alert" className="error">{error}</p>}
    {requiresReload && !error && (
      <p role="status">
        {latch.uncertain
          ? 'Kết quả chuyển trạng thái trước chưa xác định rõ trên máy chủ. Hãy tải lại trạng thái hồ sơ để đối soát trước khi thao tác tiếp.'
          : 'Trạng thái hồ sơ trên máy chủ đã thay đổi. Cần tải lại trạng thái thành công trước khi tiếp tục.'}
      </p>
    )}
    {action.status === 'completed' && (
      <label htmlFor={`wf-instructions-${record.ma_ho_so}`}>
        Lời dặn kết luận khi chốt hồ sơ (tùy chọn)
        <textarea id={`wf-instructions-${record.ma_ho_so}`} name="instructions" maxLength={8000} disabled={isBusy || requiresReload} placeholder="Nhập dặn dò điều trị / tái khám trước khi chốt…" />
      </label>
    )}
    {action.status === 'completed' ? (
      confirmComplete ? (
        <div className="confirm-actions-row">
          <button type="submit" disabled={isBusy || requiresReload}>{isBusy ? 'Đang cập nhật…' : 'Xác nhận hoàn tất & khóa hồ sơ'}</button>
          <button type="button" className="secondary" disabled={isBusy} onClick={() => setConfirmComplete(false)}>Hủy</button>
        </div>
      ) : (
        <button type="button" disabled={isBusy || requiresReload} onClick={() => setConfirmComplete(true)}>{action.label}</button>
      )
    ) : (
      <button type="submit" disabled={isBusy || requiresReload}>{isBusy ? 'Đang cập nhật…' : action.label}</button>
    )}
    {requiresReload && (
      <button className="secondary" type="button" disabled={latch.readbackPending} onClick={handleReload}>
        {latch.readbackPending ? 'Đang tải lại trạng thái…' : 'Tải lại trạng thái hồ sơ'}
      </button>
    )}
  </form>
}
