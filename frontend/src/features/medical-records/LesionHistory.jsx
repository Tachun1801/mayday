import { useState } from 'react'
import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { PrivateImage } from '../media/MediaPanel.jsx'
import { LesionCreateForm, LesionPhotoForm } from './LesionForms.jsx'
import { LesionEpisodeEditDelete, LesionLocationEditDelete, LesionMilestoneComparison, LesionPhotoDeleteAction, LesionPhotoMilestoneForm } from './LesionActions.jsx'
function EpisodeDetails({ episode, episodeId, path, recordPath, writable, attachmentRevision = 0, recovery, onEpisodeChanged }) {
  const [locationRevision, setLocationRevision] = useState(0)
  const [photoRevision, setPhotoRevision] = useState(0)
  const reloadLocations = () => setLocationRevision((value) => value + 1)
  const reloadPhotos = () => setPhotoRevision((value) => value + 1)
  const locationLatch = recovery?.forKey(`staff:episode:${episodeId}:location`)
  const photoLatch = recovery?.forKey(`staff:episode:${episodeId}:photo`)
  return <div>
    <LesionEpisodeEditDelete episode={episode} writable={writable} onChanged={onEpisodeChanged} recovery={recovery?.forKey(`staff:episode:${episodeId}:edit`)} />
    {writable && <LesionCreateForm path={`${path}/locations`} location reload={reloadLocations} recovery={locationLatch} />}
    <RemoteTable path={`${path}/locations`} refreshKey={locationRevision} title="Vị trí tổn thương" idField="ma_vi_tri_ton_thuong" columns={[
      ['ma_vi_tri_ton_thuong', 'Mã vị trí'], ['vi_tri_co_the', 'Vị trí cơ thể'], ['thoi_diem_xuat_hien', 'Xuất hiện'], ['ten_thuoc_lien_quan', 'Thuốc liên quan đã ghi nhận'],
    ]} renderDetails={(loc) => <LesionLocationEditDelete location={loc} listPath={`${path}/locations`} writable={writable} onChanged={reloadLocations} recovery={recovery?.forKey(`staff:loc:${loc.ma_vi_tri_ton_thuong}:edit`)} />} />
    {writable && <LesionPhotoForm path={`${path}/photos`} recordPath={recordPath} locationPath={`${path}/locations`} attachmentRevision={attachmentRevision} locationRevision={locationRevision} reload={reloadPhotos} recovery={photoLatch} />}
    <LesionMilestoneComparison photosPath={`${path}/photos`} recordPath={recordPath} refreshKey={photoRevision} />
    <RemoteTable path={`${path}/photos`} refreshKey={photoRevision} title="Ảnh và thông tin tiến triển" idField="ma_anh" columns={[
      ['ma_anh', 'Mã ảnh'], ['ma_vi_tri_ton_thuong', 'Mã vị trí'], ['thoi_diem_chup', 'Thời điểm chụp'], ['moc_tien_trien', 'Mốc tiến triển đã lưu'],
      ['diem_ngua_nrs', 'Ngứa NRS'], ['diem_dau_nrs', 'Đau NRS'], ['diem_bong_rat_nrs', 'Bỏng rát NRS'], ['so_luong_not_san', 'Số nốt sẩn đã ghi nhận'],
    ]} renderDetails={(item) => <><PrivateImage path={`${recordPath}/attachments/${encodeURIComponent(item.ma_tep_dinh_kem)}/content`} />
      {writable && <LesionPhotoForm path={`${path}/photos/${encodeURIComponent(item.ma_anh)}`} initial={item} reload={reloadPhotos} recovery={recovery?.forKey(`staff:photo:${item.ma_anh}:patch`)} />}
      <LesionPhotoMilestoneForm photo={item} listPath={`${path}/photos`} writable={writable} onUpdated={reloadPhotos} recovery={recovery?.forKey(`staff:photo:${item.ma_anh}:milestone`)} />
      <LesionPhotoDeleteAction photoId={item.ma_anh} writable={writable} onDeleted={reloadPhotos} />
    </>} />
  </div>
}
export function LesionHistory({ recordPath, writable = false, attachmentRevision = 0, recovery }) {
  const localRecovery = useMutationRecovery(`${recordPath}/lesions`)
  const ownerRecovery = recovery || localRecovery
  const [episodesRevision, setEpisodesRevision] = useState(0)
  const reloadEpisodes = () => setEpisodesRevision((value) => value + 1)
  const episodeLatch = ownerRecovery.forKey('staff:create-episode')
  return <div>
    {writable && <LesionCreateForm path={`${recordPath}/lesions`} reload={reloadEpisodes} recovery={episodeLatch} />}
    <RemoteTable path={`${recordPath}/lesions`} refreshKey={episodesRevision} title="Các đợt tổn thương da" idField="ma_dot_ton_thuong_da" columns={[
      ['ma_dot_ton_thuong_da', 'Mã đợt'], ['ten_dot_ton_thuong_da', 'Tên đợt'], ['thoi_diem_xuat_hien', 'Thời điểm xuất hiện'], ['hoan_canh_xuat_hien', 'Hoàn cảnh đã ghi nhận'],
    ]} renderDetails={(item) => <EpisodeDetails key={item.ma_dot_ton_thuong_da} episode={item} episodeId={item.ma_dot_ton_thuong_da} recordPath={recordPath} writable={writable} attachmentRevision={attachmentRevision} path={`${recordPath}/lesions/${encodeURIComponent(item.ma_dot_ton_thuong_da)}`} recovery={ownerRecovery} onEpisodeChanged={reloadEpisodes} />} />
  </div>
}
