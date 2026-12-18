import { DeferredDetails } from '../../shared/ui/DeferredDetails.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { PrivateImage } from '../media/MediaPanel.jsx'
import { LesionHistory } from '../medical-records/LesionHistory.jsx'

const MILESTONE_COLUMNS = [
  ['start', '1. Khởi phát', 'emr-metric-pill--info'],
  ['peak', '2. Đỉnh điểm', 'emr-metric-pill--danger'],
  ['normal', '3. Hồi phục', 'emr-metric-pill--ok'],
]

export function EmrLesionProgressionPanel({
  recordId,
  episodes = [],
  writable = false,
  refreshKey = 0,
  onReloadWorkspace = null,
}) {
  const safeEpisodes = Array.isArray(episodes) ? episodes : []
  const recordPath = `/medical-records/${encodeURIComponent(recordId)}`

  return (
    <section className="emr-card" aria-label="Bảng theo dõi tiến triển tổn thương da">
      <div className="emr-card__head">
        <div>
          <h2 className="emr-card__title">Theo dõi tiến triển đợt tổn thương da</h2>
        </div>
      </div>

      {safeEpisodes.length === 0 ? (
        <p style={{ fontSize: '0.84rem', color: 'var(--dm-text-muted)' }}>
          Chưa ghi nhận đợt tổn thương da có gắn mốc tiến triển trên hồ sơ này.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: '0.9rem', marginBottom: '0.85rem' }}>
          {safeEpisodes.map((ep) => {
            const locations = Array.isArray(ep.locations) ? ep.locations : []
            const locationNameById = new Map(
              locations.map((loc) => [String(loc.ma_vi_tri_ton_thuong), loc.vi_tri_co_the]),
            )
            const photos = Array.isArray(ep.photos) ? ep.photos : []

            return (
              <div
                key={ep.ma_dot_ton_thuong_da}
                style={{
                  padding: '0.75rem',
                  borderRadius: '8px',
                  border: '1px solid var(--dm-border)',
                  background: 'var(--dm-surface-subtle)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.6rem' }}>
                  <div>
                    <strong>
                      Đợt #{ep.ma_dot_ton_thuong_da}
                      {ep.ten_dot_ton_thuong_da ? ` · ${ep.ten_dot_ton_thuong_da}` : ''}
                    </strong>
                    {ep.thoi_diem_xuat_hien && (
                      <span style={{ fontSize: '0.8rem', color: 'var(--dm-text-muted)', marginLeft: '0.5rem' }}>
                        ({showValue(ep.thoi_diem_xuat_hien)})
                      </span>
                    )}
                  </div>
                  {locations.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                      {locations.map((loc) => (
                        <span key={loc.ma_vi_tri_ton_thuong} className="badge badge-neutral">
                          📍 {loc.vi_tri_co_the}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="emr-grid-3">
                  {MILESTONE_COLUMNS.map(([mKey, mTitle, pillTone]) => {
                    const mPhotos = photos.filter((p) => String(p.moc_tien_trien || '').toLowerCase() === mKey)
                    return (
                      <div
                        key={mKey}
                        style={{
                          padding: '0.6rem',
                          borderRadius: '8px',
                          border: '1px solid var(--dm-border)',
                          background: 'var(--dm-surface, #ffffff)',
                          display: 'grid',
                          alignContent: 'start',
                          gap: '0.5rem',
                        }}
                      >
                        <span className={`emr-metric-pill ${pillTone}`}>{mTitle}</span>
                        {mPhotos.length === 0 ? (
                          <span style={{ fontSize: '0.78rem', color: 'var(--dm-text-muted)' }}>Chưa có ảnh mốc này</span>
                        ) : (
                          mPhotos.map((p) => {
                            const locName = p.ma_vi_tri_ton_thuong != null
                              ? locationNameById.get(String(p.ma_vi_tri_ton_thuong))
                              : null
                            return (
                              <div
                                key={p.ma_anh}
                                style={{
                                  paddingTop: '0.35rem',
                                  borderTop: '1px dashed var(--dm-border)',
                                  display: 'grid',
                                  gap: '0.35rem',
                                  fontSize: '0.79rem',
                                }}
                              >
                                {locName && <div><strong>Vị trí:</strong> {locName}</div>}
                                <div className="tabular-nums" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                                  {p.diem_ngua_nrs != null && <span className="badge badge-neutral">Ngứa NRS: {p.diem_ngua_nrs}/10</span>}
                                  {p.diem_dau_nrs != null && <span className="badge badge-neutral">Đau NRS: {p.diem_dau_nrs}/10</span>}
                                  {p.diem_bong_rat_nrs != null && <span className="badge badge-neutral">Bỏng rát NRS: {p.diem_bong_rat_nrs}/10</span>}
                                  {p.so_luong_not_san != null && <span className="badge badge-neutral">Số nốt sẩn: {p.so_luong_not_san}</span>}
                                  {p.chi_so_auas_cuc_bo != null && (
                                    <span className="emr-metric-pill emr-metric-pill--info">
                                      AUAS cục bộ: {p.chi_so_auas_cuc_bo}
                                    </span>
                                  )}
                                </div>
                                {p.ma_tep_dinh_kem != null && (
                                  <PrivateImage
                                    path={`${recordPath}/attachments/${encodeURIComponent(p.ma_tep_dinh_kem)}/content`}
                                  />
                                )}
                              </div>
                            )
                          })
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <DeferredDetails summary="Quản lý chi tiết đợt tổn thương &amp; vị trí cơ thể">
        <LesionHistory recordPath={recordPath} writable={writable} hideComparison refreshKey={refreshKey} onChanged={onReloadWorkspace} />
      </DeferredDetails>
    </section>
  )
}
