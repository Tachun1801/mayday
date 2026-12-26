import { useId, useState } from 'react'
import { useResource } from '../use-resource.js'
import { Pagination, ResourceState } from './DataView.jsx'

export function PagedChoice({
  path,
  name,
  label,
  idField,
  textField,
  required = false,
  images = false,
  refreshKey = 0,
  showId = false,
  formatOption = null,
  emptyLabel,
  missingPathMessage = 'Thiếu đường dẫn danh sách để lựa chọn.',
}) {
  const id = useId()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const enabled = Boolean(path)
  const state = useResource(enabled ? `${path}?page=${page}&limit=20` : '', { refreshKey, enabled })
  const rawItems = Array.isArray(state.data?.items) ? state.data.items : []
  const items = rawItems.filter((item) => !images || ['jpg', 'png', 'webp'].includes(item.dinh_dang_tep))
  const placeholder = emptyLabel ?? (required ? 'Chọn ảnh đã tải lên hồ sơ' : 'Chưa chọn vị trí')
  const optionLabel = (item) => {
    if (typeof formatOption === 'function') return formatOption(item)
    const text = item?.[textField] || 'Không có tên'
    return showId ? `#${item?.[idField]} · ${text}` : text
  }

  if (!enabled) {
    return <div>
      <label htmlFor={id}>{label}<select id={id} name={name} required={required} disabled value=""><option value="">{placeholder}</option></select></label>
      <small role="alert">{missingPathMessage}</small>
    </div>
  }

  return <div>
    <label htmlFor={id}>{label}<select
      id={id}
      name={name}
      required={required}
      value={selected?.id || ''}
      onChange={(event) => {
        const item = items.find((row) => String(row[idField]) === event.target.value)
        setSelected(item ? { id: String(item[idField]), label: optionLabel(item) } : null)
      }}
    >
      <option value="">{placeholder}</option>
      {selected && !items.some((item) => String(item[idField]) === selected.id) && (
        <option value={selected.id}>{selected.label}</option>
      )}
      {items.map((item) => (
        <option key={item[idField]} value={String(item[idField])}>{optionLabel(item)}</option>
      ))}
    </select></label>
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      <Pagination page={page} total={state.data?.total} onChange={setPage} title={label} />
    )}
  </div>
}
