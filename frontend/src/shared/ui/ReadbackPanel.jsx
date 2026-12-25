import { useEffect, useRef, useState } from 'react'
import { useResource } from '../use-resource.js'
import { FieldDetails } from './DataView.jsx'
import { showValue } from './format-value.js'
import { resolveReadbackTarget } from './readback-validate.js'

function buildReadbackPath(basePath, paginated, page) {
  if (!basePath) return ''
  return paginated
    ? `${basePath}${basePath.includes('?') ? '&' : '?'}page=${page}&limit=20`
    : basePath
}

export function ReadbackPanel({ recovery, config = null, reload = null }) {
  const [page, setPage] = useState(1)
  const [panelError, setPanelError] = useState('')
  const [verifiedData, setVerifiedData] = useState(null)
  const [browsePage, setBrowsePage] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const activeTokenRef = useRef(null)
  const activeControllerRef = useRef(null)
  const recoveryRef = useRef(recovery)
  useEffect(() => {
    recoveryRef.current = recovery
  }, [recovery])

  const scopeKey = recovery?.scopeKey
  const formKey = recovery?.formKey
  const basePath = config?.path || (typeof reload === 'string' ? reload : null)
  const paginated = Boolean(config?.paginated)
  const queryPath = buildReadbackPath(basePath, paginated, page)
  const reader = useResource(queryPath, { enabled: false })

  useEffect(() => () => {
    activeControllerRef.current?.abort()
    if (activeTokenRef.current) {
      recoveryRef.current?.invalidateEvidence?.(activeTokenRef.current)
      activeTokenRef.current = null
    }
  }, [scopeKey, formKey, basePath])

  async function runReadback(targetPage = page) {
    if (!recovery?.locked || recovery.readbackPending) return
    const controller = new AbortController()
    const token = recovery.beginReadback(controller)
    if (!token) return
    activeTokenRef.current = token
    activeControllerRef.current = controller
    setPanelError('')
    setVerifiedData(null)
    setBrowsePage(null)
    setSelectedId('')
    try {
      let data
      if (basePath) {
        data = await reader.refetch({
          signal: controller.signal,
          path: buildReadbackPath(basePath, paginated, targetPage),
        })
      } else if (typeof reload === 'function') {
        data = await reload({ signal: controller.signal, page: targetPage })
      } else {
        throw new Error('Chưa cấu hình đường dẫn đọc lại dữ liệu.')
      }
      if (controller.signal.aborted) {
        recovery.reportReadback(token, 'aborted')
        return
      }
      if (typeof config?.normalize === 'function') {
        data = config.normalize(data)
      }
      const isCurrent = () => !controller.signal.aborted && activeTokenRef.current === token && recovery.isReadbackCurrent(token)
      const found = await resolveReadbackTarget(data, config, isCurrent)
      if (typeof config?.findTarget === 'function') {
        if (!found) {
          recovery.reportReadback(token, 'error')
          activeTokenRef.current = null
          setBrowsePage({
            page: targetPage,
            total: typeof data.total === 'number' || typeof data.total === 'string' ? Number(data.total) : data.items.length,
            items: data.items,
          })
          setPanelError('Chưa tìm thấy bản ghi cần đối soát ở trang này. Chuyển sang trang khác để tìm đúng bản ghi.')
          return
        }
        if (typeof config?.apply === 'function') {
          await config.apply(found, data)
        }
      } else if (typeof config?.apply === 'function') {
        await config.apply(data)
      }
      if (!recovery.reportReadback(token, 'success')) return
      const evidence = config?.allowConfirmSaved === false && Array.isArray(found)
        ? { ...data, items: found }
        : data
      if (recovery.conflict) {
        if (config?.allowConfirmSaved === false) {
          setVerifiedData(evidence)
          return
        }
        recovery.completeConflict(token)
        config?.onConflictResolved?.()
        if (typeof reload === 'function' && basePath) {
          try { await reload(data) } catch { /* UI refresh after conflict unlock */ }
        }
      } else {
        setVerifiedData(evidence)
        if (typeof reload === 'function' && basePath) {
          try { await reload(data) } catch { /* Keep verified evidence even if sibling refresh fails */ }
        }
      }
    } catch (failure) {
      if (controller.signal.aborted || failure?.aborted) {
        recovery.reportReadback(token, 'aborted')
        return
      }
      recovery.reportReadback(token, 'error')
      setPanelError(failure?.message || 'Chưa đọc lại được dữ liệu từ máy chủ.')
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null
      }
    }
  }

  function changePage(nextPage) {
    if (nextPage < 1 || recovery?.readbackPending) return
    setPage(nextPage)
    setVerifiedData(null)
    setBrowsePage(null)
    setSelectedId('')
    if (activeTokenRef.current) {
      recovery.invalidateEvidence(activeTokenRef.current)
      activeTokenRef.current = null
    }
    runReadback(nextPage)
  }

  function handleConfirm() {
    if (config?.allowConfirmSaved === false || !recovery?.readbackDone || !recovery.readbackToken) return
    const resetForm = config?.mode ? config.mode === 'create' : true
    const token = recovery.readbackToken
    if (recovery.confirmSaved(token, { resetForm })) {
      activeTokenRef.current = null
      setVerifiedData(null)
      setBrowsePage(null)
      setSelectedId('')
      config?.onConfirmed?.(verifiedData, selectedId)
    }
  }

  const items = Array.isArray(verifiedData?.items) ? verifiedData.items : null
  const idField = config?.idField || 'id'
  const columns = config?.columns || null
  const requireSelection = Boolean(config?.requireSelection && items)
  const canConfirm = config?.allowConfirmSaved !== false && recovery?.uncertain && recovery?.readbackDone && (!requireSelection || Boolean(selectedId))
  const paginationTotal = verifiedData && verifiedData.total !== undefined
    ? Number(verifiedData.total)
    : browsePage
      ? Number(browsePage.total)
      : null

  return <div className="readback-panel">
    <p role="status">
      {recovery?.uncertain
        ? 'Kết quả thao tác trước chưa xác định rõ trên máy chủ. Hãy bấm Đọc lại dữ liệu để đối chiếu dữ liệu thực tế từ server; không tự động gửi lại và không tải lại toàn trang (F5 sẽ làm mất phiên đăng nhập trong bộ nhớ). Khóa này chỉ giữ trong bộ nhớ phiên hiện tại vì chưa có idempotency lưu trữ.'
        : 'Thông tin hoặc trạng thái trên máy chủ đã thay đổi. Cần đọc lại dữ liệu thành công trước khi thao tác tiếp.'}
    </p>
    {(reload || basePath) && (
      <button type="button" className="secondary" disabled={recovery?.readbackPending} onClick={() => runReadback(page)}>
        {recovery?.readbackPending ? 'Đang đọc lại dữ liệu…' : 'Đọc lại dữ liệu'}
      </button>
    )}
    {panelError && <p role="alert" className="error">{panelError}</p>}
    {config?.allowConfirmSaved === false && <p role="status">{config.unresolvedMessage}</p>}
    {paginated && browsePage && Number.isFinite(paginationTotal) && (
      <div className="pagination">
        <button type="button" disabled={page <= 1 || recovery?.readbackPending} onClick={() => changePage(page - 1)}>Trang trước</button>
        <span>Trang {page} · {showValue(paginationTotal)} bản ghi</span>
        <button type="button" disabled={page * 20 >= paginationTotal || recovery?.readbackPending} onClick={() => changePage(page + 1)}>Trang sau</button>
      </div>
    )}
    {(recovery?.uncertain || config?.allowConfirmSaved === false) && recovery?.readbackDone && verifiedData && (
      <div className="readback-evidence">
        {!items && Array.isArray(config?.fields) && (
          <FieldDetails record={verifiedData} fields={config.fields} />
        )}
        {items && columns && (
          items.length === 0
            ? <p>{config?.allowEmptyConfirm ? 'Danh sách hiện không còn mục nào (trống).' : 'Danh sách ở trang hiện tại chưa có bản ghi. Không tự mở khóa gửi lại khi chưa xác minh được kết quả.'}</p>
            : <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {requireSelection && <th scope="col">Đối chiếu</th>}
                      {columns.map(([field, label]) => <th key={field} scope="col">{label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const rowId = String(item[idField] ?? '')
                      return <tr key={rowId}>
                        {requireSelection && (
                          <td>
                            <input
                              type="radio"
                              name={`confirm-${recovery.scopeKey}-${recovery.formKey}`}
                              aria-label={`Chọn bản ghi ${rowId}`}
                              checked={selectedId === rowId}
                              onChange={() => setSelectedId(rowId)}
                            />
                          </td>
                        )}
                        {columns.map(([field, , meta]) => <td key={field}>{showValue(item[field], meta)}</td>)}
                      </tr>
                    })}
                  </tbody>
                </table>
              </div>
        )}
        {paginated && Number.isFinite(paginationTotal) && (
          <div className="pagination">
            <button type="button" disabled={page <= 1 || recovery.readbackPending} onClick={() => changePage(page - 1)}>Trang trước</button>
            <span>Trang {page} · {showValue(paginationTotal)} bản ghi</span>
            <button type="button" disabled={page * 20 >= paginationTotal || recovery.readbackPending} onClick={() => changePage(page + 1)}>Trang sau</button>
          </div>
        )}
        {config?.allowConfirmSaved !== false && (!items || items.length > 0 || config?.allowEmptyConfirm) && (
          <button type="button" className="secondary" disabled={!canConfirm} onClick={handleConfirm}>
            Đã thấy bản ghi đã lưu — kết thúc thao tác này
          </button>
        )}
      </div>
    )}
  </div>
}
