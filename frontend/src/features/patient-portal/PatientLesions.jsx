import { useId, useState } from 'react'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { FieldDetails, RemoteTable } from '../../shared/ui/DataView.jsx'
import { PagedChoice } from '../../shared/ui/PagedChoice.jsx'
import { PrivateImage } from '../media/MediaPanel.jsx'
import { LesionPhotoForm } from '../medical-records/LesionForms.jsx'
import { LesionEpisodeEditDelete, LesionLocationEditDelete, LesionMilestoneComparison, LesionPhotoDeleteAction, LesionPhotoMilestoneForm } from '../medical-records/LesionActions.jsx'

export function PatientLesions({ recordPath, writable, attachmentRevision = 0, recovery }) {
  const localRecovery = useMutationRecovery(`${recordPath}/lesions`)
  const ownerRecovery = recovery || localRecovery
  const [episodesRevision, setEpisodesRevision] = useState(0)
  const reloadEpisodes = () => setEpisodesRevision((value) => value + 1)
  const episodeLatch = ownerRecovery.forKey('patient-create-episode')
  return <section aria-label="Theo dõi tổn thương của tôi"><h2>Theo dõi tổn thương da</h2>
    {writable && <LesionNameForm path={`${recordPath}/lesions`} reload={reloadEpisodes} recovery={episodeLatch} />}
    <RemoteTable title="Các đợt tổn thương" path={`${recordPath}/lesions`} refreshKey={episodesRevision} idField="ma_dot_ton_thuong_da" columns={[
      ['ten_dot_ton_thuong_da', 'Tên đợt'], ['thoi_diem_xuat_hien', 'Thời điểm xuất hiện'],
    ]} renderDetails={(episode) => <PatientEpisode key={episode.ma_dot_ton_thuong_da} episode={episode} episodeId={episode.ma_dot_ton_thuong_da} recordPath={recordPath} path={`${recordPath}/lesions/${encodeURIComponent(episode.ma_dot_ton_thuong_da)}`} writable={writable} attachmentRevision={attachmentRevision} recovery={ownerRecovery} onEpisodeChanged={reloadEpisodes} />} />
  </section>
}
function PatientEpisode({ episode, episodeId, recordPath, path, writable, attachmentRevision = 0, recovery, onEpisodeChanged }) {
  const [locationRevision, setLocationRevision] = useState(0)
  const [photoRevision, setPhotoRevision] = useState(0)
  const reloadLocations = () => setLocationRevision((value) => value + 1)
  const reloadPhotos = () => setPhotoRevision((value) => value + 1)
  const locationLatch = recovery?.forKey(`episode:${episodeId}:create-location`)
  const photoLatch = recovery?.forKey(`episode:${episodeId}:create-photo`)
  return <div>
    <LesionEpisodeEditDelete episode={episode} writable={writable} onChanged={onEpisodeChanged} recovery={recovery?.forKey(`episode:${episodeId}:edit`)} />
    {writable && <LesionNameForm path={`${path}/locations`} location reload={reloadLocations} recovery={locationLatch} />}
    <RemoteTable title="Vị trí tổn thương" path={`${path}/locations`} refreshKey={locationRevision} idField="ma_vi_tri_ton_thuong" columns={[
      ['vi_tri_co_the', 'Vị trí cơ thể'], ['thoi_diem_xuat_hien', 'Thời điểm xuất hiện'],
    ]} renderDetails={(loc) => <LesionLocationEditDelete location={loc} listPath={`${path}/locations`} writable={writable} onChanged={reloadLocations} recovery={recovery?.forKey(`loc:${loc.ma_vi_tri_ton_thuong}:edit`)} />} />
    {writable && <PatientPhotoForm path={`${path}/photos`} recordPath={recordPath} locationPath={`${path}/locations`} attachmentRevision={attachmentRevision} locationRevision={locationRevision} reload={reloadPhotos} recovery={photoLatch} />}
    <LesionMilestoneComparison photosPath={`${path}/photos`} recordPath={recordPath} refreshKey={photoRevision} />
    <RemoteTable title="Ảnh tiến triển và triệu chứng" path={`${path}/photos`} refreshKey={photoRevision} idField="ma_anh" columns={[
      ['thoi_diem_chup', 'Ngày giờ chụp'], ['moc_tien_trien', 'start: khởi phát / peak: đỉnh / normal: bình thường'], ['diem_ngua_nrs', 'Ngứa NRS'],
    ]} renderDetails={(photo) => <>
      <FieldDetails record={photo} fields={[['diem_dau_nrs', 'Đau NRS'], ['diem_bong_rat_nrs', 'Bỏng rát NRS'], ['so_luong_not_san', 'Số nốt sẩn đã ghi nhận']]} />
      <PrivateImage path={`${recordPath}/attachments/${encodeURIComponent(photo.ma_tep_dinh_kem)}/content`} />
      {writable && <LesionPhotoForm path={`${path}/photos/${encodeURIComponent(photo.ma_anh)}`} initial={photo} reload={reloadPhotos} recovery={recovery?.forKey(`photo:${photo.ma_anh}:patch`)} />}
      <LesionPhotoMilestoneForm photo={photo} listPath={`${path}/photos`} writable={writable} onUpdated={reloadPhotos} recovery={recovery?.forKey(`photo:${photo.ma_anh}:milestone`)} />
      <LesionPhotoDeleteAction photoId={photo.ma_anh} writable={writable} onDeleted={reloadPhotos} />
    </>} />
  </div>
}

export function LesionNameForm({ path, location = false, reload, recovery }) {
  const id = useId(), title = location ? 'Thêm vị trí trên cơ thể' : 'Ghi nhận đợt tổn thương mới'
  const mutation = useMutation(path, 'POST', reload, { recovery, kind: 'create' })
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutation.save(location ? { vi_tri_co_the: String(form.get('name')).trim() } : { ten_dot_ton_thuong_da: String(form.get('name')).trim(), chi_tiet_dot_ton_thuong: form.get('description') || null })
  }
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
      <label htmlFor={`${id}-name`}>{location ? 'Vị trí cơ thể' : 'Tên đợt tổn thương'}<input id={`${id}-name`} name="name" required maxLength={255} /></label>
      {!location && <label htmlFor={`${id}-description`}>Ghi chú của bạn<textarea id={`${id}-description`} name="description" maxLength={8000} /></label>}
      <button type="submit">Lưu ghi nhận</button>
    </fieldset><MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form></details>
}

export function PatientPhotoForm({ path, recordPath, locationPath, attachmentRevision = 0, locationRevision = 0, reload, recovery }) {
  const id = useId(), mutation = useMutation(path, 'POST', reload, { recovery, kind: 'create' }), [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget), time = new Date(String(form.get('taken')))
    const attachmentId = String(form.get('attachment') || '').trim()
    if (!/^[1-9][0-9]*$/.test(attachmentId)) { setError('Vui lòng chọn ảnh đã tải lên hợp lệ.'); return }
    if (!Number.isFinite(time.getTime())) { setError('Vui lòng nhập ngày giờ chụp hợp lệ.'); return }
    setError('')
    mutation.save({ ma_tep_dinh_kem: attachmentId, ma_vi_tri_ton_thuong: form.get('location') || null,
      thoi_diem_chup: time.toISOString(), moc_tien_trien: String(form.get('stage')) })
  }
  const readback = {
    path,
    paginated: true,
    mode: 'create',
    idField: 'ma_anh',
    columns: [['ma_anh', 'Mã ảnh'], ['thoi_diem_chup', 'Ngày giờ chụp'], ['moc_tien_trien', 'Mốc']],
  }
  return <details><summary>Thêm ảnh tiến triển vào đợt này</summary><p>Tải ảnh ở mục ảnh đính kèm phía trên, sau đó chọn ảnh để gắn vào đợt tổn thương. Có thể cập nhật điểm triệu chứng sau khi lưu.</p>
    <form key={mutation.recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}><fieldset disabled={mutation.pending || mutation.requiresReadback}>
      <legend>Ảnh của đợt tổn thương</legend>
      <PagedChoice path={`${recordPath}/attachments`} refreshKey={attachmentRevision} name="attachment" label="Ảnh đã tải lên hồ sơ" idField="id" textField="ten_tep_goc" required images />
      <PagedChoice path={locationPath} refreshKey={locationRevision} name="location" label="Vị trí trong đợt này" idField="ma_vi_tri_ton_thuong" textField="vi_tri_co_the" />
      <label htmlFor={`${id}-taken`}>Ngày giờ chụp (giờ thiết bị)<input id={`${id}-taken`} name="taken" type="datetime-local" required /></label>
      <label htmlFor={`${id}-stage`}>Mốc tiến triển<select id={`${id}-stage`} name="stage" required defaultValue=""><option value="" disabled>Chọn mốc</option><option value="start">Khởi phát</option><option value="peak">Đỉnh điểm</option><option value="normal">Bình thường đã ghi nhận</option></select></label>
      <button type="submit">Lưu ảnh tiến triển</button>
    </fieldset>{error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} /></form>
  </details>
}
