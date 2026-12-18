import { useId } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { PrivateImage } from '../media/MediaPanel.jsx'

export function LesionEpisodeEditDelete({ episode, writable, onChanged, recovery = null }) {
  const id = useId()
  const episodeId = episode?.ma_dot_ton_thuong_da
  const mutation = useMutation(`/lesion-episodes/${encodeURIComponent(episodeId || '')}`, 'PATCH', onChanged, { recovery, kind: 'update' })
  if (!writable || !episodeId) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    const desc = String(form.get('description') || '').trim()
    const payload = { name, description: desc || null }
    mutation.save(payload)
  }
  return <details><summary>Sửa / xóa đợt #{episodeId}</summary>
    <form key={JSON.stringify(episode)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật đợt tổn thương</legend>
        <label htmlFor={`${id}-name`}>Tên đợt<input id={`${id}-name`} name="name" required maxLength={255} defaultValue={episode.ten_dot_ton_thuong_da || ''} /></label>
        <label htmlFor={`${id}-desc`}>Ghi chú<textarea id={`${id}-desc`} name="description" maxLength={8000} defaultValue={episode.chi_tiet_dot_ton_thuong || ''} /></label>
        <button type="submit">Lưu thay đổi đợt</button>
      </fieldset>
      <MutationStatus mutation={mutation} reload={onChanged} readback={{
        path: `/lesion-episodes/${encodeURIComponent(episodeId)}`,
        mode: 'update',
        expectedIdField: 'episode_id',
        expectedId: String(episodeId),
        fields: [['episode_id', 'Mã đợt'], ['name', 'Tên đợt'], ['description', 'Ghi chú']],
        apply: () => onChanged?.(),
      }} />
    </form>
    <ConfirmDeleteButton
      path={`/lesion-episodes/${encodeURIComponent(episodeId)}`}
      label="Xóa đợt"
      confirmLabel={`Xác nhận xóa đợt #${episodeId} (chỉ xóa được khi chưa có vị trí/ảnh)?`}
      onDeleted={onChanged}
    />
  </details>
}

export function LesionLocationEditDelete({ location, listPath = '', writable, onChanged, recovery = null }) {
  const id = useId()
  const locationId = location?.ma_vi_tri_ton_thuong
  const mutation = useMutation(`/lesion-locations/${encodeURIComponent(locationId || '')}`, 'PATCH', onChanged, { recovery, kind: 'update' })
  if (!writable || !locationId) return null
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutation.save({ body_part: String(form.get('body_part') || '').trim() })
  }
  const readback = listPath ? {
    path: listPath,
    paginated: true,
    mode: 'update',
    idField: 'ma_vi_tri_ton_thuong',
    columns: [['ma_vi_tri_ton_thuong', 'Mã vị trí'], ['vi_tri_co_the', 'Vị trí cơ thể']],
    findTarget: (data) => data?.items?.find((row) => String(row.ma_vi_tri_ton_thuong) === String(locationId)) || null,
    apply: () => onChanged?.(),
  } : null
  return <details><summary>Sửa / xóa vị trí #{locationId}</summary>
    <form key={JSON.stringify(location)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật vị trí tổn thương</legend>
        <label htmlFor={`${id}-part`}>Vị trí cơ thể<input id={`${id}-part`} name="body_part" required maxLength={255} defaultValue={location.vi_tri_co_the || ''} /></label>
        <button type="submit">Lưu thay đổi vị trí</button>
      </fieldset>
      <MutationStatus mutation={mutation} reload={onChanged} readback={readback} />
    </form>
    <ConfirmDeleteButton
      path={`/lesion-locations/${encodeURIComponent(locationId)}`}
      label="Xóa vị trí"
      confirmLabel={`Xác nhận xóa vị trí #${locationId} (chỉ xóa được khi chưa có ảnh)?`}
      onDeleted={onChanged}
    />
  </details>
}

export function LesionPhotoMilestoneForm({ photo, listPath = '', writable, onUpdated, recovery = null }) {
  const id = useId()
  const photoId = photo?.ma_anh
  const mutation = useMutation(`/lesion-photos/${encodeURIComponent(photoId || '')}/milestone`, 'PATCH', onUpdated, {
    recovery,
    kind: 'update',
    validateResponse: (data) => Boolean(data && typeof data === 'object' && String(data.photo_id) === String(photoId)),
  })
  if (!writable || !photoId) return null

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = { milestone: String(form.get('milestone') || '') }
    for (const [field, key] of [['itch', 'itch_score'], ['pain', 'pain_score'], ['burn', 'burn_score'], ['hives', 'hives_count']]) {
      const val = String(form.get(field) || '').trim()
      if (val !== '') payload[key] = Number(val)
    }
    mutation.save(payload)
  }

  return <details><summary>Đổi nhanh mốc tiến triển và triệu chứng</summary>
    <form key={JSON.stringify(photo)} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Cập nhật mốc ảnh #{photoId}</legend>
        <label htmlFor={`${id}-ms`}>Mốc tiến triển
          <select id={`${id}-ms`} name="milestone" required defaultValue={photo.moc_tien_trien || 'start'}>
            <option value="start">Khởi phát (start)</option>
            <option value="peak">Đỉnh điểm (peak)</option>
            <option value="normal">Bình thường (normal)</option>
          </select>
        </label>
        <label htmlFor={`${id}-itch`}>Ngứa NRS (0–10)<input id={`${id}-itch`} name="itch" type="number" min={0} max={10} step={1} defaultValue={photo.diem_ngua_nrs ?? ''} /></label>
        <label htmlFor={`${id}-pain`}>Đau NRS (0–10)<input id={`${id}-pain`} name="pain" type="number" min={0} max={10} step={1} defaultValue={photo.diem_dau_nrs ?? ''} /></label>
        <label htmlFor={`${id}-burn`}>Bỏng rát NRS (0–10)<input id={`${id}-burn`} name="burn" type="number" min={0} max={10} step={1} defaultValue={photo.diem_bong_rat_nrs ?? ''} /></label>
        <label htmlFor={`${id}-hives`}>Số nốt sẩn<input id={`${id}-hives`} name="hives" type="number" min={0} max={10000} step={1} defaultValue={photo.so_luong_not_san ?? ''} /></label>
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Cập nhật mốc'}</button>
      </fieldset>
      <MutationStatus mutation={mutation} reload={onUpdated} readback={listPath ? {
        path: listPath,
        paginated: true,
        mode: 'update',
        idField: 'ma_anh',
        columns: [['ma_anh', 'Mã ảnh'], ['moc_tien_trien', 'Mốc'], ['diem_ngua_nrs', 'Ngứa NRS']],
        findTarget: (data) => data?.items?.find((row) => String(row.ma_anh) === String(photoId)) || null,
        apply: () => onUpdated?.(),
      } : null} />
    </form>
  </details>
}

const MILESTONE_COLS = [
  ['start', 'Khởi phát (start)'],
  ['peak', 'Đỉnh điểm (peak)'],
  ['normal', 'Bình thường (normal)'],
]

export function LesionMilestoneComparison({ photosPath, recordPath, refreshKey = 0 }) {
  const state = useResource(`${photosPath}?page=1&limit=50`, { refreshKey })
  if (state.loading || state.error) return <ResourceState {...state} />
  const items = Array.isArray(state.data?.items) ? state.data.items : []
  if (!items.length) return null
  return <details><summary>Xem tiến triển theo 3 mốc (Khởi phát → Đỉnh điểm → Bình thường)</summary>
    <div className="milestone-grid">
      {MILESTONE_COLS.map(([key, label]) => {
        const group = items.filter((item) => item.moc_tien_trien === key)
        return <div key={key} className="milestone-col">
          <h4>{label} ({group.length})</h4>
          {group.length === 0 ? <p><small>Chưa có ảnh ở mốc này.</small></p> : group.map((photo) => (
            <article key={photo.ma_anh} className="clinical-detail">
              <p><strong>Ảnh #{photo.ma_anh}</strong>{photo.ma_vi_tri_ton_thuong ? ` · Vị trí #${photo.ma_vi_tri_ton_thuong}` : ''}</p>
              <p><small>Chụp: {showValue(photo.thoi_diem_chup)} · Ngứa: {photo.diem_ngua_nrs ?? '—'} · Đau: {photo.diem_dau_nrs ?? '—'} · Bỏng rát: {photo.diem_bong_rat_nrs ?? '—'} · Nốt sẩn: {photo.so_luong_not_san ?? '—'}</small></p>
              <PrivateImage path={`${recordPath}/attachments/${encodeURIComponent(photo.ma_tep_dinh_kem)}/content`} />
            </article>
          ))}
        </div>
      })}
    </div>
  </details>
}

export function LesionPhotoDeleteAction({ photoId, writable, onDeleted }) {
  if (!writable || !photoId) return null
  return <ConfirmDeleteButton
    path={`/lesion-photos/${encodeURIComponent(photoId)}`}
    label="Xóa ảnh tiến triển"
    confirmLabel={`Xác nhận xóa ảnh tiến triển #${photoId}?`}
    onDeleted={onDeleted}
  />
}
