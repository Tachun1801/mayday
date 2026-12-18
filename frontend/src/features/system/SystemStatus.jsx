import { useContext, useEffect, useState } from 'react'
import { SessionContext } from '../../shared/session/context.js'
import { isSessionActive } from '../auth/session.js'
import { fetchSystemStatus } from './system.api.js'
import { OpenApiExplorerPanel } from './OpenApiExplorerPanel.jsx'

export function SystemStatus() {
  const sessionCtx = useContext(SessionContext)
  const session = sessionCtx?.session || null
  const isStaff = Boolean(isSessionActive(session) && session?.user?.staff_id)
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchSystemStatus(controller.signal)
      .then(() => { if (!controller.signal.aborted) setStatus('success') })
      .catch(() => { if (!controller.signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setStatus('loading')
    setAttempt((value) => value + 1)
  }

  return (
    <>
      <section aria-labelledby="status-heading">
        <div className="page-header-row">
          <h2 id="status-heading" style={{ marginBottom: 0 }}>Trạng thái hệ thống</h2>
          <span className={`badge ${status === 'success' ? 'badge-completed' : status === 'error' ? 'badge-cancelled' : 'badge-in-progress'}`}>
            {status === 'loading' ? 'Đang kiểm tra' : status === 'success' ? 'Ổn định' : 'Gián đoạn'}
          </span>
        </div>
        <p role="status" aria-live="polite">
          {status === 'loading' && 'Đang kiểm tra kết nối…'}
          {status === 'success' && 'Dịch vụ đang hoạt động.'}
          {status === 'error' && 'Chưa thể kết nối dịch vụ. Vui lòng thử lại.'}
        </p>
        {status === 'error' && <button type="button" onClick={retry}>Thử lại</button>}
      </section>
      {isStaff && <OpenApiExplorerPanel />}
    </>
  )
}
