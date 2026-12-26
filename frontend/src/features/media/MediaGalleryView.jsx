import { useEffect, useRef, useState } from 'react'
import { fetchImage } from '../../shared/api/media.js'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { formatBytes, formatEnumDisplay, formatUploaderRoleBadge } from '../../shared/ui/clinical-labels.js'
import { useSession } from '../auth/context.js'
import { analyzeAttachmentAi, revokeTrackedObjectUrls } from './media-gallery-urls.js'
import { classifySharpnessScore } from './image-quality.js'

const PREVIEWABLE_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp']

const CATEGORY_FILTERS = [
  ['ALL', 'Tất cả'],
  ['TON_THUONG', 'Ảnh tổn thương'],
  ['XET_NGHIEM', 'Kết quả xét nghiệm'],
  ['DON_THUOC', 'Đơn thuốc / Hồ sơ cũ'],
  ['KHAC', 'Khác'],
]

function matchesCategoryFilter(item, filterKey) {
  if (filterKey === 'ALL') return true
  const raw = String(item?.phan_loai_muc_dich || '').toUpperCase()
  if (filterKey === 'TON_THUONG') return raw.includes('TON_THUONG')
  if (filterKey === 'XET_NGHIEM') return raw.includes('XET_NGHIEM') || raw.includes('CLS')
  if (filterKey === 'DON_THUOC') return raw.includes('DON_THUOC')
  return !raw.includes('TON_THUONG') && !raw.includes('XET_NGHIEM') && !raw.includes('CLS') && !raw.includes('DON_THUOC')
}

export function MediaGalleryView({
  items = [],
  attachmentsPath,
  initialCompareIds = [],
  initialLightboxItem = null,
  initialThumbUrls = {},
  initialThumbErrors = {},
  canAnalyzeAi = true,
  showUploaderRoleBadge = true,
  writable = false,
  onDeleted = null,
}) {
  const { session, signOut } = useSession()
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [thumbUrls, setThumbUrls] = useState(() => initialThumbUrls)
  const [loadingIds, setLoadingIds] = useState({})
  const [thumbErrors, setThumbErrors] = useState(() => initialThumbErrors)
  const [batchLoading, setBatchLoading] = useState(false)
  const [compareIds, setCompareIds] = useState(() => initialCompareIds.slice(0, 2).map(String))
  const [lightboxItem, setLightboxItem] = useState(() => initialLightboxItem)
  const [itchById, setItchById] = useState({})
  const [aiStateById, setAiStateById] = useState({})

  const trackedUrlsRef = useRef(new Map())
  const controllersRef = useRef(new Map())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    const tracked = trackedUrlsRef.current
    const controllers = controllersRef.current
    return () => {
      mountedRef.current = false
      for (const ctrl of controllers.values()) ctrl.abort()
      controllers.clear()
      revokeTrackedObjectUrls(tracked)
    }
  }, [])

  useEffect(() => {
    if (!lightboxItem) return undefined
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setLightboxItem(null)
      }
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [lightboxItem])

  const safeItems = Array.isArray(items) ? items : []
  if (safeItems.length === 0) return null

  async function loadThumb(item, { force = false } = {}) {
    const key = String(item.id)
    if (loadingIds[key] || !session?.token) return
    if (!force && (thumbUrls[key] || thumbErrors[key])) return
    if (!PREVIEWABLE_IMAGE_FORMATS.includes(String(item.dinh_dang_tep || '').toLowerCase())) return
    const controller = new AbortController()
    controllersRef.current.set(key, controller)
    setThumbErrors((prev) => ({ ...prev, [key]: '' }))
    setLoadingIds((prev) => ({ ...prev, [key]: true }))
    try {
      const blob = await fetchImage(`${attachmentsPath}/${encodeURIComponent(key)}/content`, {
        token: session.token,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const prevUrl = trackedUrlsRef.current.get(key)
      if (prevUrl) URL.revokeObjectURL(prevUrl)
      const nextUrl = URL.createObjectURL(blob)
      trackedUrlsRef.current.set(key, nextUrl)
      setThumbUrls((prev) => ({ ...prev, [key]: nextUrl }))
    } catch (err) {
      if (controller.signal.aborted || err?.aborted) return
      if (err?.status === 401) {
        signOut(session?.id)
        return
      }
      setThumbErrors((prev) => ({ ...prev, [key]: err?.message || 'Không tải được ảnh.' }))
    } finally {
      controllersRef.current.delete(key)
      if (!controller.signal.aborted && mountedRef.current) {
        setLoadingIds((prev) => ({ ...prev, [key]: false }))
      }
    }
  }

  async function loadAllThumbsSequentially(targetItems) {
    if (batchLoading) return
    setBatchLoading(true)
    try {
      for (const item of targetItems) {
        if (!mountedRef.current) break
        await loadThumb(item)
      }
    } finally {
      if (mountedRef.current) setBatchLoading(false)
    }
  }

  function toggleCompare(rawId) {
    const id = String(rawId)
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 2) return [prev[1], id]
      return [...prev, id]
    })
  }

  async function handleRunAi(item) {
    const key = String(item.id)
    if (aiStateById[key]?.loading) return
    const aiKey = `ai:${key}`
    const expectedSessionId = session?.id
    controllersRef.current.get(aiKey)?.abort()
    const controller = new AbortController()
    controllersRef.current.set(aiKey, controller)
    setAiStateById((prev) => ({ ...prev, [key]: { loading: true, error: '', result: null } }))
    try {
      const outcome = await analyzeAttachmentAi(
        `${attachmentsPath}/${encodeURIComponent(key)}/ai-analyze`,
        {
          token: session?.token,
          itchSeverity: itchById[key] ?? '',
          signal: controller.signal,
        },
      )
      if (controller.signal.aborted || !mountedRef.current) return
      if (outcome.kind === 'image') {
        const oldUrl = trackedUrlsRef.current.get(aiKey)
        if (oldUrl) URL.revokeObjectURL(oldUrl)
        const nextUrl = URL.createObjectURL(outcome.blob)
        trackedUrlsRef.current.set(aiKey, nextUrl)
        setAiStateById((prev) => ({
          ...prev,
          [key]: {
            loading: false,
            error: '',
            result: { imageUrl: nextUrl, disclaimer: outcome.disclaimer, prediction: null },
          },
        }))
      } else {
        setAiStateById((prev) => ({
          ...prev,
          [key]: {
            loading: false,
            error: '',
            result: {
              imageUrl: null,
              disclaimer: outcome.data?.disclaimer || 'Kết quả AI chỉ mang tính tham khảo.',
              prediction: outcome.data?.prediction || {},
            },
          },
        }))
      }
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError' || err?.aborted || !mountedRef.current) return
      if (err?.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setAiStateById((prev) => ({
        ...prev,
        [key]: { loading: false, error: err?.message || 'Phân tích AI thất bại.', result: null },
      }))
    } finally {
      if (controllersRef.current.get(aiKey) === controller) {
        controllersRef.current.delete(aiKey)
      }
    }
  }

  const filteredItems = safeItems.filter((item) => matchesCategoryFilter(item, categoryFilter))
  const compareItems = compareIds
    .map((cid) => safeItems.find((x) => String(x.id) === cid))
    .filter(Boolean)

  return (
    <div style={{ margin: '0.85rem 0 1.1rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.6rem' }}>
        <div className="emr-chip-group" role="tablist" aria-label="Lọc danh mục ảnh lâm sàng">
          {CATEGORY_FILTERS.map(([fKey, fLabel]) => (
            <button
              key={fKey}
              type="button"
              className={`emr-filter-pill ${categoryFilter === fKey ? 'emr-filter-pill--active' : ''}`}
              onClick={() => setCategoryFilter(fKey)}
            >
              {fLabel}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="secondary"
          disabled={batchLoading}
          style={{ minHeight: '2rem', fontSize: '0.79rem' }}
          onClick={() => {
            loadAllThumbsSequentially(filteredItems)
          }}
        >
          {batchLoading ? 'Đang tải tuần tự…' : `Tải ảnh thu nhỏ trang này (${filteredItems.length})`}
        </button>
      </div>

      {compareItems.length === 2 && (
        <section className="media-compare-tray" aria-label="Khay đối chiếu 2 ảnh tiến triển">
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Khay đối chiếu 2 ảnh tiến triển song song</strong>
            <button type="button" className="secondary" onClick={() => setCompareIds([])}>Đóng đối chiếu</button>
          </div>
          {compareItems.map((cItem) => {
            const cKey = String(cItem.id)
            const cUrl = thumbUrls[cKey]
            return (
              <div key={`cmp-${cKey}`} className="media-gallery-card">
                <strong>#{cItem.id} · {cItem.ten_tep_goc}</strong>
                <div style={{ fontSize: '0.77rem', color: 'var(--dm-text-muted)' }}>
                  {cItem.thoi_diem_tao ? showValue(cItem.thoi_diem_tao) : ''} {cItem.mo_ta_tep ? `· ${cItem.mo_ta_tep}` : ''}
                </div>
                {cUrl ? (
                  <img className="private-image" src={cUrl} alt={`Đối chiếu ${cItem.ten_tep_goc}`} style={{ maxHeight: '260px', objectFit: 'contain' }} />
                ) : (
                  <button type="button" className="secondary" onClick={() => loadThumb(cItem, { force: true })}>
                    Tải ảnh #{cItem.id} để đối chiếu
                  </button>
                )}
              </div>
            )
          })}
        </section>
      )}

      <div className="media-gallery-grid">
        {filteredItems.map((item) => {
          const key = String(item.id)
          const url = thumbUrls[key]
          const isCompared = compareIds.includes(key)
          const aiState = aiStateById[key]
          const roleBadge = showUploaderRoleBadge ? formatUploaderRoleBadge(item.uploaded_by_role) : null
          const sharpness = classifySharpnessScore(item.diem_do_mo)

          return (
            <article key={key} className="media-gallery-card">
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem' }}>
                <strong className="tabular-nums" style={{ fontSize: '0.83rem' }}>#{item.id}</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                  {roleBadge && (
                    <span className={`emr-prov-badge emr-prov-badge--${roleBadge.tone}`}>
                      {roleBadge.label}
                    </span>
                  )}
                  {sharpness && (
                    <span className={`emr-metric-pill emr-metric-pill--${sharpness.tone}`} style={{ fontSize: '0.68rem' }}>
                      {sharpness.label}
                    </span>
                  )}
                  {item.phan_loai_muc_dich && (
                    <span className="badge badge-neutral" style={{ fontSize: '0.68rem' }}>
                      {formatEnumDisplay('phan_loai_muc_dich', item.phan_loai_muc_dich)}
                    </span>
                  )}
                </div>
              </div>

              {url ? (
                <img
                  className="media-gallery-thumb"
                  src={url}
                  alt={`Ảnh lâm sàng ${item.ten_tep_goc}`}
                  onClick={() => setLightboxItem(item)}
                  style={{ cursor: 'zoom-in' }}
                />
              ) : (
                <button
                  type="button"
                  className="secondary"
                  style={{ height: '110px', justifyContent: 'center' }}
                  disabled={Boolean(loadingIds[key])}
                  onClick={() => loadThumb(item, { force: true })}
                >
                  {loadingIds[key] ? 'Đang tải ảnh…' : 'Xem thu nhỏ bảo mật'}
                </button>
              )}
              {thumbErrors[key] && (
                <p role="alert" style={{ margin: 0, fontSize: '0.74rem' }}>{thumbErrors[key]}</p>
              )}

              <div style={{ fontSize: '0.8rem', fontWeight: 600, wordBreak: 'break-word' }}>{item.ten_tep_goc}</div>
              {item.mo_ta_tep && <div style={{ fontSize: '0.76rem', color: 'var(--dm-text-secondary)' }}>{item.mo_ta_tep}</div>}
              <div className="tabular-nums" style={{ fontSize: '0.72rem', color: 'var(--dm-text-muted)' }}>
                {String(item.dinh_dang_tep || '').toUpperCase()} · {formatBytes(item.dung_luong_byte)}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: 'auto' }}>
                <button
                  type="button"
                  className="secondary"
                  style={{ flex: 1, minHeight: '1.95rem', fontSize: '0.75rem' }}
                  onClick={() => {
                    loadThumb(item)
                    setLightboxItem(item)
                  }}
                >
                  Phóng to
                </button>
                <button
                  type="button"
                  className={isCompared ? '' : 'secondary'}
                  style={{ flex: 1, minHeight: '1.95rem', fontSize: '0.75rem' }}
                  onClick={() => {
                    loadThumb(item)
                    toggleCompare(key)
                  }}
                >
                  {isCompared ? '✓ Đang so sánh' : 'So sánh 2 ảnh'}
                </button>
              </div>
              {writable && item?.id && (
                <div style={{ display: 'flex' }}>
                  <ConfirmDeleteButton
                    path={`/image-attachments/${encodeURIComponent(item.id)}`}
                    label="Xóa ảnh đính kèm"
                    confirmLabel={`Xác nhận xóa ảnh đính kèm #${item.id} (chỉ người tải lên xóa được khi chưa gắn vào ảnh tiến triển)?`}
                    onDeleted={onDeleted}
                  />
                </div>
              )}

              {canAnalyzeAi && <div style={{ paddingTop: '0.4rem', borderTop: '1px dashed var(--dm-border)', display: 'grid', gap: '0.3rem' }}>
                <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                  <select
                    aria-label={`Độ ngứa cho phân tích AI ảnh #${key}`}
                    value={itchById[key] ?? ''}
                    onChange={(e) => setItchById((prev) => ({ ...prev, [key]: e.target.value }))}
                    style={{ minHeight: '1.9rem', fontSize: '0.74rem', padding: '0.15rem 0.35rem' }}
                  >
                    <option value="">Ngứa (tùy chọn)</option>
                    <option value="0">0 - Không ngứa</option>
                    <option value="1">1 - Ngứa nhẹ</option>
                    <option value="2">2 - Ngứa vừa</option>
                    <option value="3">3 - Ngứa nặng</option>
                  </select>
                  <button
                    type="button"
                    className="secondary"
                    style={{ minHeight: '1.9rem', fontSize: '0.74rem', whiteSpace: 'nowrap' }}
                    disabled={Boolean(aiState?.loading)}
                    onClick={() => handleRunAi(item)}
                  >
                    {aiState?.loading ? 'Đang chạy AI…' : 'Phân tích AI'}
                  </button>
                </div>
                <small style={{ fontSize: '0.68rem', color: 'var(--dm-text-muted)' }}>
                  AI chỉ mang tính tham khảo hỗ trợ lâm sàng, không thay thế bác sĩ.
                </small>
                {aiState?.error && <p role="alert" style={{ fontSize: '0.75rem', margin: 0 }}>{aiState.error}</p>}
                {aiState?.result && (
                  <div className="emr-alert emr-alert--info" style={{ padding: '0.45rem 0.6rem', margin: 0, fontSize: '0.75rem' }}>
                    <div><strong>Kết quả AI:</strong></div>
                    {aiState.result.imageUrl && (
                      <img src={aiState.result.imageUrl} alt={`Kết quả AI ảnh #${key}`} style={{ width: '100%', borderRadius: '6px', marginTop: '0.3rem' }} />
                    )}
                    {aiState.result.prediction && (
                      <ul style={{ margin: '0.25rem 0', paddingLeft: '1rem' }}>
                        {Object.entries(aiState.result.prediction).map(([pKey, pVal]) => (
                          <li key={pKey}>{pKey}: <strong>{typeof pVal === 'object' ? JSON.stringify(pVal) : String(pVal)}</strong></li>
                        ))}
                      </ul>
                    )}
                    <div style={{ fontStyle: 'italic', marginTop: '0.2rem' }}>{aiState.result.disclaimer}</div>
                  </div>
                )}
              </div>}
            </article>
          )
        })}
      </div>

      {lightboxItem && (() => {
        const lbKey = String(lightboxItem.id)
        const lbFmt = String(lightboxItem.dinh_dang_tep || '').toLowerCase()
        const isPreviewable = PREVIEWABLE_IMAGE_FORMATS.includes(lbFmt)
        return (
          <div
            className="dm-modal-backdrop"
            onMouseDown={(e) => { if (e.target === e.currentTarget) setLightboxItem(null) }}
          >
            <div className="dm-modal-card" role="dialog" aria-modal="true" aria-label={`Xem phóng to ${lightboxItem.ten_tep_goc}`}>
              <div className="dm-modal-header">
                <strong>#{lightboxItem.id} · {lightboxItem.ten_tep_goc}</strong>
                <button type="button" className="secondary" onClick={() => setLightboxItem(null)}>Đóng</button>
              </div>
              {lightboxItem.mo_ta_tep && <p style={{ marginTop: 0 }}>{lightboxItem.mo_ta_tep}</p>}
              {thumbUrls[lbKey] ? (
                <img
                  src={thumbUrls[lbKey]}
                  alt={lightboxItem.ten_tep_goc}
                  style={{ width: '100%', maxHeight: '72vh', objectFit: 'contain', borderRadius: '8px' }}
                />
              ) : !isPreviewable ? (
                <p role="status">Định dạng tệp này không hỗ trợ xem phóng to trực tiếp.</p>
              ) : thumbErrors[lbKey] ? (
                <div role="alert" className="error">
                  <p>{thumbErrors[lbKey]}</p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => loadThumb(lightboxItem, { force: true })}
                  >
                    Thử tải lại
                  </button>
                </div>
              ) : (
                <p role="status">Đang tải ảnh gốc bảo mật…</p>
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
