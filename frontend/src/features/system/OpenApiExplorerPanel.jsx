import { useMemo, useState } from 'react'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'

const HTTP_METHODS = ['ALL', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const METHOD_BADGE_TONES = {
  GET: 'emr-metric-pill--info',
  POST: 'emr-metric-pill--ok',
  PUT: 'emr-metric-pill--warn',
  PATCH: 'emr-metric-pill--warn',
  DELETE: 'emr-metric-pill--danger',
}

export function OpenApiExplorerPanel({
  initialSpec = null,
  initialTag = 'ALL',
  initialMethod = 'ALL',
  initialKeyword = '',
}) {
  const state = useResource('/openapi.json', { enabled: !initialSpec })
  const [selectedTag, setSelectedTag] = useState(initialTag)
  const [selectedMethod, setSelectedMethod] = useState(initialMethod)
  const [keyword, setKeyword] = useState(initialKeyword)
  const [visibleCount, setVisibleCount] = useState(60)

  const spec = initialSpec || state.data
  const validPaths = spec && spec.paths && typeof spec.paths === 'object' && !Array.isArray(spec.paths)
    ? spec.paths
    : null
  const tagsSummary = Array.isArray(spec?.tags_summary) ? spec.tags_summary : []

  const operations = useMemo(() => {
    if (!validPaths) return []
    const items = []
    for (const [routePath, pathObj] of Object.entries(validPaths)) {
      if (!pathObj || typeof pathObj !== 'object') continue
      for (const [rawMethod, op] of Object.entries(pathObj)) {
        const method = rawMethod.toUpperCase()
        if (!HTTP_METHODS.includes(method) || method === 'ALL' || !op || typeof op !== 'object') continue
        const tags = Array.isArray(op.tags) && op.tags.length > 0 ? op.tags : ['Khác']
        const responses = op.responses && typeof op.responses === 'object'
          ? Object.entries(op.responses).map(([code, meta]) => `${code}${meta?.description ? ` (${meta.description})` : ''}`)
          : []
        const parameters = Array.isArray(op.parameters) ? op.parameters : []
        const reqContent = op.requestBody?.content && typeof op.requestBody.content === 'object'
          ? op.requestBody.content
          : null
        const jsonBody = reqContent?.['application/json'] || null
        const reqSchema = jsonBody?.schema || null
        const reqProps = reqSchema?.properties && typeof reqSchema.properties === 'object'
          ? Object.entries(reqSchema.properties).map(([k, v]) => `${k}${Array.isArray(reqSchema.required) && reqSchema.required.includes(k) ? '*' : ''}: ${v?.type || 'any'}`)
          : []
        const reqExample = jsonBody?.example !== undefined ? jsonBody.example : null
        const reqMediaTypes = reqContent ? Object.keys(reqContent) : []
        items.push({
          id: `${method} ${routePath}`,
          method,
          path: routePath,
          summary: op.summary || '',
          description: op.description || '',
          tags,
          parameters,
          reqProps,
          reqExample,
          reqMediaTypes,
          responses,
        })
      }
    }
    return items
  }, [validPaths])

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    return operations.filter((item) => {
      if (selectedTag !== 'ALL' && !item.tags.includes(selectedTag)) return false
      if (selectedMethod !== 'ALL' && item.method !== selectedMethod) return false
      if (kw && !item.path.toLowerCase().includes(kw) && !item.summary.toLowerCase().includes(kw)) return false
      return true
    })
  }, [operations, selectedTag, selectedMethod, keyword])

  return (
    <section className="emr-card" style={{ marginTop: '1.2rem' }} aria-label="Trình tra cứu Hợp đồng API OpenAPI">
      <div className="emr-card__head">
        <div>
          <h2 className="emr-card__title">Trình tra cứu Hợp đồng API &amp; Slide 1–11 (Live OpenAPI Explorer)</h2>
          <p className="emr-card__sub">
            Tra cứu trực tiếp tài liệu hợp đồng OpenAPI 3.0 đang chạy trên máy chủ (đường dẫn, phương thức HTTP và mã phản hồi chuẩn hóa)
          </p>
        </div>
        {validPaths && (
          <span className="emr-metric-pill emr-metric-pill--info tabular-nums">
            OpenAPI {spec.info?.openapi || '3.0'} · {spec.total_paths || Object.keys(validPaths).length} đường dẫn · {operations.length} thao tác
          </span>
        )}
      </div>

      {!initialSpec && <ResourceState loading={state.loading} error={state.error} retry={state.retry} />}

      {!state.loading && !state.error && !validPaths && (
        <p style={{ fontSize: '0.84rem', color: 'var(--dm-text-muted)', margin: 0 }}>
          Tài liệu hợp đồng OpenAPI sẽ hiển thị tại đây khi kết nối máy chủ hoàn tất.
        </p>
      )}

      {validPaths && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Lọc nhanh theo đường dẫn hoặc mô tả (VD: workspace, analytics, uas7, sessions)…"
              aria-label="Lọc đường dẫn OpenAPI"
              style={{ flex: '1 1 260px' }}
            />
            <div className="emr-chip-group" role="group" aria-label="Lọc theo HTTP Method">
              {HTTP_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`emr-filter-pill ${selectedMethod === m ? 'emr-filter-pill--active' : ''}`}
                  onClick={() => setSelectedMethod(m)}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {tagsSummary.length > 0 && (
            <div className="emr-chip-group" style={{ marginBottom: '0.75rem' }} role="group" aria-label="Lọc theo nhóm nghiệp vụ">
              <button
                type="button"
                className={`emr-filter-pill ${selectedTag === 'ALL' ? 'emr-filter-pill--active' : ''}`}
                onClick={() => { setSelectedTag('ALL'); setVisibleCount(60) }}
              >
                Tất cả ({operations.length})
              </button>
              {tagsSummary.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  className={`emr-filter-pill ${selectedTag === t.tag ? 'emr-filter-pill--active' : ''}`}
                  onClick={() => { setSelectedTag(t.tag); setVisibleCount(60) }}
                >
                  {t.tag} ({t.count})
                </button>
              ))}
            </div>
          )}

          <div style={{ fontSize: '0.79rem', color: 'var(--dm-text-muted)', marginBottom: '0.45rem' }}>
            Hiển thị <strong>{Math.min(filtered.length, visibleCount)}</strong> / {filtered.length} endpoint khớp bộ lọc
          </div>

          <div style={{ display: 'grid', gap: '0.45rem', maxHeight: '440px', overflowY: 'auto' }}>
            {filtered.slice(0, visibleCount).map((op) => (
              <details key={op.id} className="openapi-op-card">
                <summary className="openapi-op-card__summary">
                  <div className="openapi-op-card__head">
                    <span className="openapi-op-card__chev" aria-hidden="true">▸</span>
                    <span className={`emr-metric-pill tabular-nums ${METHOD_BADGE_TONES[op.method] || ''}`}>
                      {op.method}
                    </span>
                    <code style={{ fontWeight: 600 }}>{op.path}</code>
                    {op.tags.map((tg) => (
                      <span key={tg} className="badge badge-neutral" style={{ fontSize: '0.68rem' }}>{tg}</span>
                    ))}
                  </div>
                  {op.summary && <div className="openapi-op-card__sumtext">{op.summary}</div>}
                </summary>
                <div className="openapi-op-card__body">
                  {op.description && op.description !== op.summary && (
                    <p style={{ margin: 0, color: 'var(--dm-text-secondary)' }}>{op.description}</p>
                  )}
                  {op.parameters.length > 0 && (
                    <div>
                      <strong>Tham số:</strong>{' '}
                      {op.parameters.map((p) => `${p.name} (${p.in}${p.required ? ', bắt buộc' : ''})`).join(' · ')}
                    </div>
                  )}
                  {op.reqProps.length > 0 && (
                    <div>
                      <strong>Trường Request body (JSON):</strong>{' '}
                      <code>{op.reqProps.join(', ')}</code>
                    </div>
                  )}
                  {op.reqExample !== null && (
                    <div>
                      <strong>Mẫu Request body (JSON):</strong>
                      <pre className="openapi-op-card__code"><code>{JSON.stringify(op.reqExample, null, 2)}</code></pre>
                    </div>
                  )}
                  {op.reqProps.length === 0 && op.reqExample === null && op.reqMediaTypes.length > 0 && (
                    <div>
                      <strong>Request body:</strong>{' '}
                      <code>{op.reqMediaTypes.join(', ')}</code>
                    </div>
                  )}
                  {op.responses.length > 0 && (
                    <div className="tabular-nums" style={{ color: 'var(--dm-text-muted)' }}>
                      <strong>Phản hồi:</strong> {op.responses.join(' · ')}
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
          {filtered.length > visibleCount && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
              <button type="button" className="secondary" onClick={() => setVisibleCount((c) => c + 60)}>
                Hiển thị thêm 60
              </button>
              <button type="button" className="secondary" onClick={() => setVisibleCount(filtered.length)}>
                Hiển thị tất cả ({filtered.length})
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
