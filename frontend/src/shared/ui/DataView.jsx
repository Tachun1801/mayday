import { Link } from 'react-router-dom'
import { Fragment, useId, useState } from 'react'
import { useResource } from '../use-resource.js'
import { DeferredDetails } from './DeferredDetails.jsx'
import { showValue } from './format-value.js'

export function ResourceState({ loading, error, retry }) {
  if (loading) return <p role="status">Đang tải dữ liệu…</p>
  if (error) return <div role="alert" className="error"><p>{error}</p><button type="button" onClick={retry}>Thử lại</button></div>
  return null
}

export function FieldDetails({ record, fields }) {
  return <dl className="details">{fields.map(([field, label, meta]) => {
    const value = field.split('.').reduce((current, part) => current?.[part], record)
    return <div key={field}><dt>{label}</dt><dd>{typeof meta?.render === 'function' ? meta.render(value, record) : showValue(value, meta)}</dd></div>
  })}</dl>
}

export function DetailView({ path, fields, children, dataKey }) {
  const state = useResource(path)
  if (state.loading || state.error) return <ResourceState {...state} />
  const record = dataKey ? state.data?.[dataKey] : state.data
  if (!record) return <p>Chưa có dữ liệu.</p>
  return <><FieldDetails record={record} fields={fields} />{typeof children === 'function' ? children(record, state.refetch, { applyData: state.applyData, refetch: state.refetch, retry: state.retry }) : children}</>
}

export function DataTable({ items, columns, idField, detailBase, title = 'Danh sách dữ liệu', renderDetails, rowNumberOffset = null, emptyMessage = 'Chưa có dữ liệu phù hợp.' }) {
  if (!Array.isArray(items)) return <p role="alert">Phản hồi danh sách không hợp lệ.</p>
  if (items.length === 0) return <p>{emptyMessage}</p>
  const showIndex = Number.isInteger(rowNumberOffset) && rowNumberOffset >= 0
  const colSpan = columns.length + (showIndex ? 1 : 0) + (detailBase ? 1 : 0)
  return <div className="table-scroll"><table><caption className="sr-only">{title}</caption><thead><tr>{showIndex && <th scope="col" className="col-stt">STT</th>}{columns.map(([field, label]) => <th key={field} scope="col">{label}</th>)}{detailBase && <th scope="col">Chi tiết</th>}</tr></thead>
    <tbody>{items.map((item, idx) => <Fragment key={String(item[idField])}><tr>{showIndex && <td className="col-stt tabular-nums">{rowNumberOffset + idx + 1}</td>}{columns.map(([field, , meta]) => <td key={field}>{typeof meta?.render === 'function' ? meta.render(item[field], item) : showValue(item[field], meta)}</td>)}{detailBase && <td><Link to={`${detailBase}/${encodeURIComponent(item[idField])}`}>Xem <span className="sr-only">{showValue(item[idField])}</span></Link></td>}</tr>
      {renderDetails && <tr className="table-detail-row"><td className="table-detail-cell" colSpan={colSpan}><DeferredDetails summary={`Xem chi tiết ${showValue(item[idField])}`}>{() => renderDetails(item)}</DeferredDetails></td></tr>}
    </Fragment>)}</tbody>
  </table></div>
}

export function RemoteTable(props) {
  // Changing resources must also reset pagination and search, including when a
  // route reuses the same component for another patient or medical record.
  return <ResourceTable key={props.path} {...props} />
}

export function Pagination({ page, total, limit = 20, title = 'danh sách', onChange, onLimitChange = null }) {
  const numericTotal = total === null || total === undefined || total === '' ? NaN : Number(total)
  const totalPages = Number.isFinite(numericTotal) && limit > 0 ? Math.max(1, Math.ceil(numericTotal / limit)) : null
  const nextDisabled = !Number.isFinite(numericTotal) || page * limit >= numericTotal
  return <nav aria-label={`Phân trang ${title}`} className="pagination">
    <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trước</button>
    <span className="tabular-nums">Trang {totalPages ? `${page}/${totalPages}` : page} · {showValue(total)} bản ghi</span>
    <button type="button" disabled={nextDisabled} onClick={() => onChange(page + 1)}>Sau</button>
    {typeof onLimitChange === 'function' && (
      <label className="pagination-limit">
        <span>Hiển thị</span>
        <select value={limit} onChange={(e) => onLimitChange(Number(e.target.value))}>
          {[10, 20, 50].map((size) => <option key={size} value={size}>{size}/trang</option>)}
        </select>
      </label>
    )}
  </nav>
}

function ResourceTable({ path, columns, idField, detailBase, search = false, title, renderDetails, refreshKey = 0, emptyMessage }) {
  const searchId = useId()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState('')
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (keyword) query.set('keyword', keyword)
  const state = useResource(`${path}?${query}`, { refreshKey })
  const items = state.data?.items
  function submit(event) {
    event.preventDefault()
    setKeyword(String(new FormData(event.currentTarget).get('keyword')).trim())
    setPage(1)
  }
  return <div className="data-block">
    {title && <h2>{title}</h2>}
    {search && <form className="search" onSubmit={submit}><label htmlFor={searchId}>Tìm kiếm<input id={searchId} name="keyword" placeholder="Nhập từ khóa" maxLength={100} /></label><button type="submit" disabled={state.loading}>Tìm</button></form>}
    <ResourceState {...state} />
    {!state.loading && !state.error && <>
      <DataTable items={items} columns={columns} idField={idField} detailBase={detailBase} title={title} renderDetails={renderDetails} rowNumberOffset={(page - 1) * limit} emptyMessage={emptyMessage} />
      {Array.isArray(items) && <Pagination page={page} total={state.data.total} limit={limit} onChange={setPage} onLimitChange={(next) => { setLimit(next); setPage(1) }} title={title} />}
    </>}
  </div>
}
