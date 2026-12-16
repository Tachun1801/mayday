import { useId, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
const groups = [
  ['Khang histamine H1 TH2', 'Kháng histamine H1 thế hệ 2 (Khang histamine H1 TH2)'],
  ['Sinh hoc/dich', 'Sinh học / đích (Sinh hoc/dich)'],
  ['Uc che mien dich', 'Ức chế miễn dịch (Uc che mien dich)'],
  ['Corticosteroid toan than', 'Corticosteroid toàn thân (Corticosteroid toan than)'],
  ['Khac', 'Khác (Khac)'],
]
const idFields = {
  branches: 'ma_chi_nhanh',
  departments: 'ma_khoa_phong',
  rooms: 'ma_phong_kham',
  drugs: 'ma_thuoc',
  'wheal-characteristics': 'ma_dac_diem_san_phu',
}
const definitions = {
  branches: [['ten_chi_nhanh', 'Tên chi nhánh', 150, true], ['dia_chi', 'Địa chỉ', 8000, true], ['so_dien_thoai', 'Điện thoại', 20], ['trang_thai', 'Trạng thái hoạt động', 'boolean', true]],
  departments: [['ten_khoa_phong', 'Tên khoa/phòng', 150, true], ['loai_khoa', 'Loại khoa', 50, true], ['mo_ta', 'Mô tả', 8000]],
  rooms: [['ten_phong_kham', 'Tên phòng khám', 150, true], ['ma_khoa_phong', 'Mã khoa trực thuộc (bỏ trống nếu chưa gắn khoa)', 20]],
  drugs: [['ten_thuoc', 'Tên thuốc', 255, true], ['hoat_chat', 'Hoạt chất', 255], ['nhom_dieu_tri', 'Nhóm điều trị', groups]],
  'wheal-characteristics': [['ten_dac_diem', 'Tên đặc điểm sẩn phù', 150, true], ['mo_ta', 'Mô tả', 8000]],
}
export function CatalogForm({ kind, initial, id: resourceId, reload, recovery }) {
  const id = useId(), creating = resourceId == null, [error, setError] = useState('')
  const [baseline, setBaseline] = useState(null)
  const currentInitial = creating ? null : (baseline || initial)
  const root = ['branches', 'departments', 'rooms'].includes(kind) ? '/facilities' : '/catalogs'
  const collectionPath = `${root}/${kind}`
  const mutation = useMutation(`${collectionPath}${creating ? '' : `/${encodeURIComponent(resourceId)}`}`, creating ? 'POST' : 'PATCH', (data) => {
    setBaseline(null)
    return reload?.(data)
  }, { recovery: creating ? recovery : null, kind: creating ? 'create' : 'update' })
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget), data = {}
    for (const [key, , type] of definitions[kind]) {
      const raw = String(form.get(key) || '').trim(), value = type === 'boolean' ? raw === 'true' : raw || null
      if (creating || value !== (currentInitial?.[key] ?? null)) data[key] = value
    }
    if (creating && kind === 'drugs') data.ma_thuoc = String(form.get('ma_thuoc') || '').trim()
    if (!Object.keys(data).length) { setError('Chưa có thay đổi để lưu.'); return }
    setError(''); mutation.save(data)
  }
  const idField = idFields[kind] || 'id'
  const readback = {
    path: collectionPath,
    paginated: true,
    mode: creating ? 'create' : 'update',
    idField,
    columns: [[idField, 'Mã'], ...definitions[kind].slice(0, 2).map(([key, label]) => [key, label])],
    findTarget: !creating ? (data) => data?.items?.find((row) => String(row[idField]) === String(resourceId)) || null : undefined,
    apply: !creating ? (found) => {
      setBaseline(found)
      reload?.()
    } : undefined,
  }
  const formKey = creating ? `create-${mutation.recovery.generation}` : JSON.stringify(currentInitial)
  return <details><summary>{creating ? 'Thêm bản ghi danh mục' : 'Cập nhật bản ghi'}</summary><form key={formKey} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>{creating ? 'Tạo mới' : `Cập nhật ${resourceId}`}</legend>
      {creating && kind === 'drugs' && <label htmlFor={`${id}-code`}>Mã thuốc<input id={`${id}-code`} name="ma_thuoc" required maxLength={50} /></label>}
      {definitions[kind].map(([key, label, type, required]) => <label key={key} htmlFor={`${id}-${key}`}>{label}
        {type === 'boolean' || Array.isArray(type)
          ? <select id={`${id}-${key}`} name={key} defaultValue={String(currentInitial?.[key] ?? '')} required={required}>
            {type !== 'boolean' && <option value="">Chưa ghi nhận</option>}
            {(type === 'boolean' ? [['true', 'Hoạt động'], ['false', 'Ngừng hoạt động']] : type).map((option) => {
              const [value, text] = Array.isArray(option) ? option : [option, option]
              return <option key={value} value={value}>{text}</option>
            })}
          </select>
          : <input
            id={`${id}-${key}`}
            name={key}
            defaultValue={currentInitial?.[key] || ''}
            required={required}
            maxLength={type}
            inputMode={key === 'ma_khoa_phong' ? 'numeric' : undefined}
            pattern={key === 'ma_khoa_phong' ? '[1-9][0-9]*' : undefined}
          />}
      </label>)}<button type="submit">{creating ? 'Thêm mới' : 'Lưu thay đổi'}</button>
    </fieldset>{error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form></details>
}
