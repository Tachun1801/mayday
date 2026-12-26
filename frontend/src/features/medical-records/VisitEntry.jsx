import { useId, useState } from 'react'
import { FixedFields, MutationStatus } from './ClinicalEditor.jsx'
import { changedFields } from './clinical-form.js'
import { useMutation } from '../../shared/use-mutation.js'
import { DrugPicker } from '../../shared/ui/CatalogPickers.jsx'
import { EAACI_TREATMENT_STEPS } from '../../shared/ui/clinical-labels.js'
import { todayInVietnam } from '../patient-portal/portal.js'
import { editorFields } from './editor-fields.js'

const STOP_PURPOSES = [
  ['Test huyet thanh tu than', 'Test huyết thanh tự thân'],
  ['Test kich thich', 'Test kích thích'],
  ['Khac', 'Khác — ghi rõ bên dưới'],
]

export function LabEntry({ path, recordPath, type, reload, recovery }) {
  const mutation = useMutation(`${path}/labs`, 'POST', reload, { recovery, kind: 'create' })
  const [error, setError] = useState('')
  const subtype = type === 'CAP' ? 'ketquacanlamsangcap' : 'ketquacanlamsangman'
  const listPath = recordPath ? `${recordPath}/labs` : path.replace(/\/visits\/[^/]+$/, '/labs')
  function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    let result
    let detail
    try {
      result = changedFields(data, 'result.', editorFields.ketquacanlamsang, {})
      detail = changedFields(data, 'detail.', editorFields[subtype], {})
    } catch (failure) {
      setError(failure?.message || 'Dữ liệu kết quả cận lâm sàng không hợp lệ.')
      return
    }
    if (!Object.keys(result).length && !Object.keys(detail).length) { setError('Nhập ít nhất một kết quả trước khi lưu.'); return }
    setError(''); mutation.save({ result, detail })
  }
  const readback = {
    path: listPath,
    paginated: true,
    mode: 'create',
    idField: 'ma_ket_qua_can_lam_sang',
    columns: [['ma_ket_qua_can_lam_sang', 'Mã kết quả'], ['ma_phien_kham', 'Mã phiên'], ['wbc', 'WBC (G/L)']],
  }
  return <details><summary>Nhập kết quả cận lâm sàng {type === 'CAP' ? 'cấp' : 'mạn'}</summary>
    <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <p>Lưu kết quả đã có. Các chỉ số tính toán do database cung cấp; biểu mẫu không tạo phiếu chỉ định xét nghiệm.</p>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Kết quả đã đo</legend>
        <FixedFields table="ketquacanlamsang" prefix="result." /><FixedFields table={subtype} prefix="detail." />
        <button type="submit">Lưu kết quả</button>
      </fieldset>{error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}
export function ObservationEntry({ path, recordPath, type, reload, recovery }) {
  const table = type === 'CAP' ? 'chitiettonthuongcaptinh' : 'chitiettonthuongsanphu'
  const sectionKind = type === 'CAP' ? 'acute-lesions' : 'chronic-lesions'
  const vitalsLatch = recovery?.forKey('visit:vitals')
  const lesionLatch = recovery?.forKey('visit:lesion-detail')
  const baseRecordPath = recordPath || path.replace(/\/visits\/[^/]+$/, '')
  return <><ObservationForm path={`${path}/details/vitals`} readbackPath={`${baseRecordPath}/clinical/vitals`} idField="ma_dau_hieu_sinh_ton" table="dauhieusinhton" title="Thêm lần ghi nhận sinh hiệu" reload={reload} recovery={vitalsLatch} />
    {(type === 'CAP' || type === 'MAN') && <ObservationForm path={`${path}/details/${sectionKind}`} readbackPath={`${baseRecordPath}/clinical/${sectionKind}`} idField={type === 'CAP' ? 'ma_chi_tiet_ton_thuong_cap_tinh' : 'ma_chi_tiet_ton_thuong'} table={table} title="Thêm mô tả tổn thương trong phiên" reload={reload} recovery={lesionLatch} />}</>
}
function ObservationForm({ path, readbackPath, idField, table, title, reload, recovery }) {
  const mutation = useMutation(path, 'POST', reload, { recovery, kind: 'create' })
  const [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    let data
    try { data = changedFields(new FormData(event.currentTarget), '', editorFields[table], {}) }
    catch (failure) { setError(failure.message); return }
    if (!Object.keys(data).length) { setError('Chưa nhập nội dung để lưu.'); return }
    setError(''); mutation.save(data)
  }
  const readback = {
    path: readbackPath,
    paginated: true,
    mode: 'create',
    idField,
    columns: [[idField, 'Mã bản ghi'], ['ma_phien_kham', 'Mã phiên']],
  }
  return <details><summary>{title}</summary><form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>{title}</legend><FixedFields table={table} /><button type="submit">Lưu lần ghi nhận</button></fieldset>
    {error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form></details>
}
export function PrescriptionEntry({ path, recordPath, reload, recovery }) {
  const mutation = useMutation(`${path}/prescriptions`, 'POST', reload, { recovery, kind: 'create' })
  const listPath = recordPath ? `${recordPath}/prescriptions` : path.replace(/\/visits\/[^/]+$/, '/prescriptions')
  const readback = {
    path: listPath,
    paginated: true,
    mode: 'create',
    idField: 'ma_don_thuoc',
    columns: [['ma_don_thuoc', 'Mã đơn'], ['ma_phien_kham', 'Mã phiên'], ['ngay_ke_don', 'Ngày kê']],
  }
  return <details><summary>Kê đơn cho phiên khám</summary>
    <PrescriptionFormFields key={mutation.recovery.generation} mutation={mutation} reload={reload} readback={readback} />
  </details>
}
function PrescriptionFormFields({ mutation, reload, readback }) {
  const id = useId()
  const [rows, setRows] = useState([0])
  const [stops, setStops] = useState([])
  const [sequence, setSequence] = useState(1)
  const [stopPurposes, setStopPurposes] = useState({})
  const [validationError, setValidationError] = useState('')
  function add(setter) { setter((items) => [...items, sequence]); setSequence((value) => value + 1) }
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const get = (name) => String(form.get(name) || '').trim()
    const ngayKeDon = get('date')
    if (!ngayKeDon) {
      setValidationError('Vui lòng chọn ngày kê đơn.')
      return
    }
    const items = []
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]
      const maThuoc = get(`drug-${row}`) || null
      const tenBoSung = get(`name-${row}`) || null
      const lieuDung = get(`dose-${row}`)
      const thoiGianDung = get(`duration-${row}`)
      if (!maThuoc && !tenBoSung) {
        setValidationError(`Thuốc ${i + 1}: vui lòng chọn mã thuốc danh mục hoặc nhập tên thuốc bổ sung.`)
        return
      }
      if (maThuoc && tenBoSung) {
        setValidationError(`Thuốc ${i + 1}: chỉ chọn mã thuốc danh mục hoặc nhập tên thuốc bổ sung, không điền đồng thời cả hai.`)
        return
      }
      if (!lieuDung) {
        setValidationError(`Thuốc ${i + 1}: vui lòng nhập liều dùng.`)
        return
      }
      if (!thoiGianDung) {
        setValidationError(`Thuốc ${i + 1}: vui lòng nhập thời gian dùng.`)
        return
      }
      items.push({
        ma_thuoc: maThuoc,
        ten_thuoc_bo_sung: tenBoSung,
        lieu_dung: lieuDung,
        thoi_gian_dung: thoiGianDung,
        ...(get(`step-${row}`) ? { ma_ke_hoach_dieu_tri: get(`step-${row}`) } : {}),
      })
    }
    const stopInstructions = []
    for (let i = 0; i < stops.length; i += 1) {
      const row = stops[i]
      const thuocCanNgung = get(`stop-drug-${row}`)
      if (!thuocCanNgung) {
        setValidationError(`Chỉ dẫn ngừng thuốc ${i + 1}: vui lòng nhập tên thuốc cần ngừng.`)
        return
      }
      const purpose = get(`purpose-${row}`) || null
      const purposeDetail = purpose === 'Khac' ? (get(`purpose-detail-${row}`) || null) : null
      if (purpose === 'Khac' && !purposeDetail) {
        setValidationError(`Chỉ dẫn ngừng thuốc ${i + 1}: vui lòng ghi rõ mục đích khác.`)
        return
      }
      stopInstructions.push({
        thuoc_can_ngung: thuocCanNgung,
        ngung_tu_ngay: get(`stop-date-${row}`) || null,
        thoi_gian_ngung_ngay: get(`stop-days-${row}`) ? Number(get(`stop-days-${row}`)) : null,
        muc_dich: purpose,
        muc_dich_khac_ghi_ro: purposeDetail,
      })
    }
    setValidationError('')
    mutation.save({
      ngay_ke_don: ngayKeDon,
      ghi_chu_dieu_tri: get('note') || null,
      items,
      stop_instructions: stopInstructions,
    })
  }
  return <form className="intake-form" onSubmit={submit} aria-busy={mutation.pending} noValidate>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Đơn thuốc mới</legend>
      <label htmlFor={`${id}-date`}>Ngày kê đơn<input id={`${id}-date`} name="date" type="date" defaultValue={todayInVietnam()} required /></label>
      <label htmlFor={`${id}-note`}>Ghi chú điều trị<textarea id={`${id}-note`} name="note" maxLength={8000} /></label>
      <p>Mỗi dòng chọn mã thuốc danh mục hoặc tên thuốc bổ sung. Nhập liều và hướng dẫn sử dụng trong “Liều dùng”; nhập thời gian dùng riêng.</p>
      {rows.map((row, index) => <fieldset key={row}><legend>Thuốc {index + 1}</legend>
        <DrugPicker id={`${id}-drug-${row}`} name={`drug-${row}`} />
        <label htmlFor={`${id}-name-${row}`}>Tên thuốc bổ sung (khi không chọn mã)<input id={`${id}-name-${row}`} name={`name-${row}`} maxLength={255} /></label>
        <label htmlFor={`${id}-dose-${row}`}>Liều dùng<input id={`${id}-dose-${row}`} name={`dose-${row}`} required maxLength={100} /></label>
        <label htmlFor={`${id}-duration-${row}`}>Thời gian dùng<input id={`${id}-duration-${row}`} name={`duration-${row}`} required maxLength={100} /></label>
        <label htmlFor={`${id}-step-${row}`}>
          Bậc phác đồ EAACI (tùy chọn)
          <select id={`${id}-step-${row}`} name={`step-${row}`} defaultValue="">
            <option value="">-- Chưa gắn bậc phác đồ --</option>
            {EAACI_TREATMENT_STEPS.map((st) => (
              <option key={st.code} value={st.code}>{st.label}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={rows.length === 1} onClick={() => setRows((items) => items.filter((item) => item !== row))}>Bỏ dòng thuốc {index + 1}</button>
      </fieldset>)}
      <button type="button" disabled={rows.length >= 50} onClick={() => add(setRows)}>Thêm dòng thuốc</button>
      {stops.map((row, index) => <fieldset key={row}><legend>Chỉ dẫn ngừng thuốc {index + 1}</legend>
        <label htmlFor={`${id}-stop-drug-${row}`}>Thuốc cần ngừng<input id={`${id}-stop-drug-${row}`} name={`stop-drug-${row}`} required maxLength={255} /></label>
        <label htmlFor={`${id}-stop-date-${row}`}>Ngừng từ ngày<input id={`${id}-stop-date-${row}`} name={`stop-date-${row}`} type="date" /></label>
        <label htmlFor={`${id}-stop-days-${row}`}>Thời gian ngừng (ngày)<input id={`${id}-stop-days-${row}`} name={`stop-days-${row}`} type="number" min={0} max={2147483647} step={1} /></label>
        <label htmlFor={`${id}-purpose-${row}`}>Mục đích<select id={`${id}-purpose-${row}`} name={`purpose-${row}`} value={stopPurposes[row] || ''} onChange={(e) => setStopPurposes((prev) => ({ ...prev, [row]: e.target.value }))}><option value="">Chưa ghi nhận</option>{STOP_PURPOSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {stopPurposes[row] === 'Khac' && (
          <label htmlFor={`${id}-purpose-detail-${row}`}>Ghi rõ nếu mục đích khác<input id={`${id}-purpose-detail-${row}`} name={`purpose-detail-${row}`} required maxLength={255} /></label>
        )}
        <button type="button" onClick={() => setStops((items) => items.filter((item) => item !== row))}>Bỏ chỉ dẫn {index + 1}</button>
      </fieldset>)}
      <button type="button" disabled={stops.length >= 50} onClick={() => add(setStops)}>Thêm chỉ dẫn ngừng thuốc</button>
      {validationError && <p role="alert" className="error">{validationError}</p>}
      <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu đơn thuốc'}</button>
    </fieldset><MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form>
}
