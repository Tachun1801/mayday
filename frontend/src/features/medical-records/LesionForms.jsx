import { useId, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { PagedChoice } from '../../shared/ui/PagedChoice.jsx'
import { formatAttachmentChoiceLabel } from '../../shared/ui/clinical-labels.js'
const stages = [['start', 'Khởi phát'], ['peak', 'Đỉnh điểm'], ['normal', 'Bình thường đã ghi nhận']]
const scores = [['diem_ngua_nrs', 'Ngứa NRS'], ['diem_dau_nrs', 'Đau NRS'], ['diem_bong_rat_nrs', 'Bỏng rát NRS'], ['so_luong_not_san', 'Số nốt sẩn đã ghi nhận']]
function timestamp(value) { if (!value) return null; const date = new Date(value); if (!Number.isFinite(date.getTime())) throw new Error('Ngày giờ chưa hợp lệ.'); return date.toISOString() }
function ContextFields({ id, medicationName }) {
  return <>
    <label htmlFor={`${id}-time`}>Ngày giờ xuất hiện (giờ thiết bị)<input id={`${id}-time`} name="thoi_diem_xuat_hien" type="datetime-local" /></label>
    <label htmlFor={`${id}-context`}>Hoàn cảnh xuất hiện<input id={`${id}-context`} name="hoan_canh_xuat_hien" maxLength={255} /></label>
    <label htmlFor={`${id}-other`}>Ghi rõ hoàn cảnh khác (chỉ khi hoàn cảnh là Khac)<textarea id={`${id}-other`} name="hoan_canh_xuat_hien_khac" maxLength={8000} /></label>
    <label htmlFor={`${id}-drug`}>Thuốc liên quan đã ghi nhận<input id={`${id}-drug`} name={medicationName} maxLength={255} /></label>
    <label htmlFor={`${id}-duration`}>Thời gian dùng thuốc trước xuất hiện<input id={`${id}-duration`} name="thoi_gian_dung_thuoc_truoc_khi_xuat_hien" maxLength={100} /></label>
    <label htmlFor={`${id}-unit`}>Đơn vị thời gian đã ghi nhận<input id={`${id}-unit`} name="don_vi_thoi_gian" maxLength={50} /></label>
  </>
}
export function LesionCreateForm({ path, location = false, reload, recovery }) {
  const id = useId(), mutation = useMutation(path, 'POST', reload, { recovery, kind: 'create' }), [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    try {
      const form = new FormData(event.currentTarget), data = Object.fromEntries([...form].map(([key, value]) => [key, value || null]))
      data.thoi_diem_xuat_hien = timestamp(data.thoi_diem_xuat_hien)
      setError(''); mutation.save(data)
    } catch (failure) { setError(failure.message) }
  }
  const title = location ? 'Thêm vị trí tổn thương' : 'Tạo đợt tổn thương da'
  const readback = {
    path,
    paginated: true,
    mode: 'create',
    idField: location ? 'ma_vi_tri_ton_thuong' : 'ma_dot_ton_thuong_da',
    columns: location
      ? [['ma_vi_tri_ton_thuong', 'Mã vị trí'], ['vi_tri_co_the', 'Vị trí cơ thể']]
      : [['ma_dot_ton_thuong_da', 'Mã đợt'], ['ten_dot_ton_thuong_da', 'Tên đợt']],
  }
  return <details><summary>{title}</summary><form key={mutation.recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>{title}</legend>
      <label htmlFor={`${id}-name`}>{location ? 'Vị trí cơ thể' : 'Tên đợt tổn thương'}<input id={`${id}-name`} name={location ? 'vi_tri_co_the' : 'ten_dot_ton_thuong_da'} required maxLength={255} /></label>
      <ContextFields id={id} medicationName={location ? 'ten_thuoc_lien_quan' : 'ten_thuoc_dung_gan_thoi_diem_xuat_hien'} />
      {!location && <label htmlFor={`${id}-description`}>Chi tiết đợt tổn thương<textarea id={`${id}-description`} name="chi_tiet_dot_ton_thuong" maxLength={8000} /></label>}
      <button type="submit">Lưu thông tin</button>
    </fieldset>{error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form></details>
}
export function LesionPhotoForm({ path, initial, recordPath = '', locationPath = '', attachmentRevision = 0, locationRevision = 0, reload, recovery }) {
  const id = useId(), editing = Boolean(initial)
  const [baseline, setBaseline] = useState(null)
  const currentInitial = editing ? (baseline || initial) : null
  const mutation = useMutation(path, editing ? 'PATCH' : 'POST', (data) => {
    setBaseline(null)
    return reload?.(data)
  }, { recovery, kind: editing ? 'update' : 'create' })
  const [error, setError] = useState('')
  const collectionPath = editing ? path.replace(/\/[^/]+$/, '') : path
  function submit(event) {
    event.preventDefault()
    try {
      const form = new FormData(event.currentTarget), data = {}
      if (!editing) {
        const attachment = String(form.get('attachment') || '')
        if (!/^[1-9][0-9]*$/.test(attachment)) throw new Error('Vui lòng chọn ảnh đã tải lên hồ sơ.')
        data.ma_tep_dinh_kem = attachment
        data.ma_vi_tri_ton_thuong = form.get('location') || null
        data.thoi_diem_chup = timestamp(form.get('taken'))
      }
      if (!editing || form.get('stage') !== currentInitial.moc_tien_trien) data.moc_tien_trien = form.get('stage')
      for (const [field] of scores) {
        const raw = form.get(field), value = raw === '' ? null : Number(raw)
        if (value !== null && (!Number.isInteger(value) || value < 0 || value > (field === 'so_luong_not_san' ? 2147483647 : 10))) throw new Error('Điểm NRS phải từ 0 đến 10; số nốt sẩn là số nguyên không âm.')
        if (!editing || value !== (currentInitial[field] ?? null)) data[field] = value
      }
      if (!Object.keys(data).length) { setError('Chưa có thay đổi để lưu.'); return }
      setError(''); mutation.save(data)
    } catch (failure) { setError(failure.message) }
  }
  const readback = {
    path: collectionPath,
    paginated: true,
    mode: editing ? 'update' : 'create',
    idField: 'ma_anh',
    columns: [['ma_anh', 'Mã ảnh'], ['moc_tien_trien', 'Mốc'], ['diem_ngua_nrs', 'Ngứa NRS']],
    findTarget: editing ? (data) => data?.items?.find((row) => String(row.ma_anh) === String(initial.ma_anh)) || null : undefined,
    apply: editing ? (found) => {
      setBaseline(found)
    } : undefined,
  }
  const formKey = editing ? JSON.stringify(currentInitial) : `create-${mutation.recovery.generation}`
  return <details><summary>{editing ? 'Cập nhật mốc và triệu chứng đã ghi nhận' : 'Gắn ảnh đã upload vào đợt tổn thương'}</summary>
    <form key={formKey} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}><fieldset disabled={mutation.pending || mutation.requiresReadback}>
      <legend>Ảnh tiến triển</legend>
      {!editing && <>
        <PagedChoice
          path={recordPath ? `${recordPath}/attachments` : ''}
          refreshKey={attachmentRevision}
          name="attachment"
          label="Ảnh đã tải lên hồ sơ"
          idField="id"
          textField="ten_tep_goc"
          required
          images
          showId
          formatOption={formatAttachmentChoiceLabel}
          missingPathMessage="Thiếu đường dẫn hồ sơ để tải danh sách ảnh đính kèm."
        />
        <PagedChoice
          path={locationPath || ''}
          refreshKey={locationRevision}
          name="location"
          label="Vị trí trong đợt này (không bắt buộc)"
          idField="ma_vi_tri_ton_thuong"
          textField="vi_tri_co_the"
          showId
          missingPathMessage="Thiếu đường dẫn đợt tổn thương để tải danh sách vị trí."
        />
        <label htmlFor={`${id}-taken`}>Ngày giờ chụp (giờ thiết bị)<input id={`${id}-taken`} name="taken" type="datetime-local" required /></label>
      </>}
      <label htmlFor={`${id}-stage`}>Mốc tiến triển<select id={`${id}-stage`} name="stage" required defaultValue={currentInitial?.moc_tien_trien || ''}><option value="" disabled>Chọn mốc</option>{stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {scores.map(([field, label]) => <label key={field} htmlFor={`${id}-${field}`}>{label}<input id={`${id}-${field}`} name={field} type="number" min={0} max={field === 'so_luong_not_san' ? 2147483647 : 10} step={1} defaultValue={currentInitial?.[field] ?? ''} /></label>)}
      <p>Đây là dữ liệu do người dùng ghi nhận; hệ thống không tự tính AUAS hoặc tạo kết quả AI.</p><button type="submit">Lưu ảnh và triệu chứng</button>
    </fieldset>{error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} /></form>
  </details>
}
