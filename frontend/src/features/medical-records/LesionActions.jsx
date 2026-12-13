import { useId } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'

export function LesionEpisodeEditDelete({ episode, writable, onChanged }) {
  const id = useId()
  const episodeId = episode?.ma_dot_ton_thuong_da
  const mutation = useMutation(`/lesion-episodes/${encodeURIComponent(episodeId || '')}`, 'PATCH', onChanged, { kind: 'update' })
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

export function LesionLocationEditDelete({ location, listPath = '', writable, onChanged }) {
  const id = useId()
  const locationId = location?.ma_vi_tri_ton_thuong
  const mutation = useMutation(`/lesion-locations/${encodeURIComponent(locationId || '')}`, 'PATCH', onChanged, { kind: 'update' })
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

export function LesionPhotoDeleteAction({ photoId, writable, onDeleted }) {
  if (!writable || !photoId) return null
  return <ConfirmDeleteButton
    path={`/lesion-photos/${encodeURIComponent(photoId)}`}
    label="Xóa ảnh tiến triển"
    confirmLabel={`Xác nhận xóa ảnh tiến triển #${photoId}?`}
    onDeleted={onDeleted}
  />
}
