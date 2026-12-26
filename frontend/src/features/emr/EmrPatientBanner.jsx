import { AppIcon } from '../../shared/ui/icons.jsx'
import { formatFirstExam, getInitials, showValue } from '../../shared/ui/format-value.js'
import { RecordStatusBadge, RecordTypeBadge } from '../../shared/ui/StatusBadge.jsx'
import {
  calculateAgeFromBirthDate,
  formatEnumDisplay,
  interpretDlqi,
  interpretUct,
  summarizeAcuteDiagnosis,
  summarizeRedFlagSymptoms,
} from '../../shared/ui/clinical-labels.js'
import { computeLiveAcuteRatios, computePrimaryUasSummary } from './emr-state.js'

const initialsOf = (fullName) => getInitials(fullName, 'BN')

const DEFAULT_TABS = [
  { key: 'A', label: 'Hành chính & BHYT' },
  { key: 'B', label: 'Bệnh án & Khám lâm sàng' },
  { key: 'C', label: 'Đơn thuốc · CLS · Tái khám' },
  { key: 'D', label: 'Ảnh tổn thương & Biểu mẫu' },
]

export function EmrPatientBanner({
  draft,
  snapshot = null,
  todayDate = new Date().toISOString().slice(0, 10),
  focusMode = false,
  onToggleFocus,
  onPrint,
  onRemindDiary = null,
  remindingDiary = false,
  activeTab = null,
  onSelectTab = null,
  tabsMeta = null,
  visitsList = [],
  selectedVisitId = '',
  onSelectVisit = null,
  recordWritable = false,
  onCreateVisit = null,
  creatingVisit = false,
  staffId = '',
  provenanceSummary = null,
  inlineClassification = null,
}) {
  const person = draft?.patient?.person || {}
  const pat = draft?.patient?.patient || {}
  const rec = draft?.record || {}
  const age = calculateAgeFromBirthDate(person.ngay_sinh)
  const bhytNumber = String(pat.bhyt_so_the || '').trim()
  const bhytExpiry = String(pat.bhyt_gia_tri_den || '').trim()
  const bhytExpired = Boolean(bhytExpiry && bhytExpiry < todayDate)

  const uas = rec.type === 'MAN' ? computePrimaryUasSummary(draft?.uasAssessment) : null
  const uctScore = draft?.proms?.uct_diem !== '' && draft?.proms?.uct_diem != null ? Number(draft.proms.uct_diem) : null
  const uctInterp = Number.isFinite(uctScore) ? interpretUct(uctScore) : null
  const dlqiScore = draft?.proms?.dlqi_diem !== '' && draft?.proms?.dlqi_diem != null ? Number(draft.proms.dlqi_diem) : null
  const dlqiInterp = Number.isFinite(dlqiScore) ? interpretDlqi(dlqiScore) : null
  const redFlagScreenings = Array.isArray(snapshot?.red_flag_screenings) ? snapshot.red_flag_screenings : []
  const urgentRedFlag = redFlagScreenings.find((item) => item?.co_nguy_co_phan_ve === true) || null
  const redFlagSymptoms = urgentRedFlag ? summarizeRedFlagSymptoms(urgentRedFlag) : []
  const cancellationInfo = snapshot?.cancellation_info || null
  const acuteDx = rec.type === 'CAP'
    ? summarizeAcuteDiagnosis(rec.detail, rec.common?.chan_doan_ban_dau_phong_kham)
    : ''
  const acuteDxSevere = Boolean(
    rec.detail?.cd_soc_phan_ve || rec.detail?.cd_phan_ve || rec.detail?.cd_may_day_cap_nang,
  )

  const integrated = Boolean(activeTab)
  const resolvedTabs = Array.isArray(tabsMeta) && tabsMeta.length > 0 ? tabsMeta : DEFAULT_TABS

  return (
    <header className={integrated ? 'emr-banner emr-phead' : 'emr-banner'} aria-label="Thanh thông tin bệnh nhân đang khám">
      <div className="emr-banner__top">
        <div className="emr-banner__identity">
          {onToggleFocus && (
            <button
              type="button"
              className="secondary emr-phead__drawer-btn emr-screen-only"
              onClick={onToggleFocus}
              title={focusMode ? 'Hiện danh sách ca' : 'Ẩn danh sách ca'}
            >
              {focusMode ? '☰ Hiện DS' : '✕ Ẩn DS'}
            </button>
          )}
          <span className="emr-avatar" aria-hidden="true">{initialsOf(person.ho_ten)}</span>
          <div>
            <h1 className="emr-banner__title">
              <span>{person.ho_ten || `Bệnh nhân #${draft?.patient?.id || '—'}`}</span>
              <RecordTypeBadge type={rec.type} />
              <RecordStatusBadge status={rec.status} />
            </h1>
            <p className="emr-banner__sub tabular-nums">
              Mã BN #{draft?.patient?.id || '—'} · Hồ sơ #{rec.id || '—'}
              {person.gioi_tinh ? ` · ${formatEnumDisplay('gioi_tinh', person.gioi_tinh)}` : ''}
              {age !== null ? ` · ${age} tuổi (${person.ngay_sinh})` : (person.ngay_sinh ? ` · NS ${person.ngay_sinh}` : '')}
              {person.so_dien_thoai ? ` · SĐT ${person.so_dien_thoai}` : ''}
              {pat.ma_his ? ` · HIS ${pat.ma_his}` : ''}
            </p>
            <p className="emr-banner__sub tabular-nums">
              Khám lần đầu: <span>{formatFirstExam(snapshot?.record?.thoi_diem_kham_lan_dau, snapshot?.record?.ngay_kham_lan_dau)}</span>
            </p>
          </div>
        </div>

        <div className="emr-actionbar__group emr-screen-only">
          {Array.isArray(visitsList) && visitsList.length > 0 && onSelectVisit && (
            <div className="emr-phead__visit">
              <select
                aria-label="Chọn phiên khám"
                value={selectedVisitId || draft?.visitId || ''}
                onChange={(e) => onSelectVisit(e.target.value)}
                className="emr-phead__visit-select"
              >
                {visitsList.map((v) => (
                  <option key={v.ma_phien_kham} value={String(v.ma_phien_kham)}>
                    Lần {v.lan_kham_thu} · {v.ngay_kham} (#{v.ma_phien_kham}{staffId && String(v.ma_bac_si) === String(staffId) ? ' · Của bạn' : ` · BS #${v.ma_bac_si}`})
                  </option>
                ))}
              </select>
              {recordWritable && onCreateVisit && (
                <button
                  type="button"
                  className="secondary emr-phead__compact-btn"
                  disabled={creatingVisit}
                  onClick={onCreateVisit}
                >
                  {creatingVisit ? 'Đang tạo…' : '+ Phiên mới'}
                </button>
              )}
            </div>
          )}
          {onRemindDiary && rec.type === 'MAN' && ['draft', 'in_progress'].includes(rec.status) && (
            <button type="button" className="secondary emr-phead__compact-btn" disabled={remindingDiary} onClick={onRemindDiary}>
              {remindingDiary ? 'Đang gửi nhắc…' : 'Nhắc ghi nhật ký UAS7'}
            </button>
          )}
          {onPrint && (
            <button type="button" className="secondary emr-phead__compact-btn" onClick={onPrint}>
              <AppIcon name="printer" size={16} />
              <span>In bệnh án A4</span>
            </button>
          )}
        </div>
      </div>

      <div className="emr-banner__pills tabular-nums">
        {bhytNumber ? (
          <span className={`emr-metric-pill ${bhytExpired ? 'emr-metric-pill--danger' : 'emr-metric-pill--info'}`}>
            BHYT: {bhytNumber}
            {bhytExpiry ? ` (đến ${bhytExpiry})` : ''}
            {bhytExpired ? ' · ⚠ BHYT hết hạn' : ''}
          </span>
        ) : (
          <span className="emr-metric-pill">Chưa khai thẻ BHYT</span>
        )}

        {rec.type === 'MAN' && rec.detail?.chan_doan_chinh && (
          <span className="emr-metric-pill emr-metric-pill--info">
            Chẩn đoán: {formatEnumDisplay('chan_doan_chinh', rec.detail.chan_doan_chinh)}
          </span>
        )}

        {rec.type === 'CAP' && acuteDx && (
          <span className={`emr-metric-pill ${acuteDxSevere ? 'emr-metric-pill--danger' : 'emr-metric-pill--info'}`}>
            Chẩn đoán: {acuteDx}
          </span>
        )}

        {uas && (
          <>
            <span className="emr-metric-pill">
              HSS7 (Sẩn phù): {uas.hss7 ?? '—'}/21
            </span>
            <span className="emr-metric-pill">
              ISS7 (Ngứa): {uas.iss7 ?? '—'}/21
            </span>
            <span className={`emr-metric-pill emr-metric-pill--${uas.interp?.tone || 'info'}`}>
              UAS7: {uas.uas7}/42 · {uas.interp?.text || ''}
            </span>
          </>
        )}

        {uctInterp && (
          <span className={`emr-metric-pill emr-metric-pill--${uctInterp.tone}`}>
            UCT: {uctScore}/16 · {uctInterp.text}
          </span>
        )}

        {dlqiInterp && (
          <span className={`emr-metric-pill emr-metric-pill--${dlqiInterp.tone}`}>
            DLQI: {dlqiScore}/30 · {dlqiInterp.text}
          </span>
        )}

        {rec.type === 'CAP' && (() => {
          const ratios = computeLiveAcuteRatios(draft?.labResult?.detail, draft?.labResult?.readonlyComputed)
          if (ratios.nlr == null) return null
          return (
            <span className="emr-metric-pill emr-metric-pill--info tabular-nums">
              NLR: {ratios.nlr}
            </span>
          )
        })()}

        {provenanceSummary}
        {inlineClassification}
      </div>

      {urgentRedFlag && (
        <div className="emr-alert emr-alert--danger" role="alert" style={{ marginTop: '0.55rem', marginBottom: 0 }}>
          <strong>🚨 CẢNH BÁO CỜ ĐỎ PHẢN VỆ (Bệnh nhân tự sàng lọc):</strong>{' '}
          {redFlagSymptoms.length > 0 ? redFlagSymptoms.join(' · ') : 'Ghi nhận nguy cơ phản vệ'}
          {urgentRedFlag.ket_qua_dieu_huong ? ` — Điều hướng: ${formatEnumDisplay(null, urgentRedFlag.ket_qua_dieu_huong)}` : ''}
          {urgentRedFlag.da_nhan_nut_goi_cap_cuu ? ' · ☎ Đã nhấn nút gọi cấp cứu' : ''}
        </div>
      )}

      {(rec.status === 'cancelled' || cancellationInfo) && (
        <div className="emr-alert emr-alert--danger" role="status" style={{ marginTop: '0.55rem', marginBottom: 0 }}>
          <strong>Hồ sơ đã hủy:</strong>{' '}
          {cancellationInfo?.cancelled_by_name
            ? `Người hủy: ${cancellationInfo.cancelled_by_name}`
            : (cancellationInfo?.cancelled_by_id ? `Mã người hủy #${cancellationInfo.cancelled_by_id}` : 'Đã hủy trên hệ thống')}
          {cancellationInfo?.cancel_reason ? ` · Lý do: ${cancellationInfo.cancel_reason}` : ''}
          {cancellationInfo?.cancelled_at ? ` · Thời điểm: ${showValue(cancellationInfo.cancelled_at)}` : ''}
        </div>
      )}

      {integrated && (
        <div className="emr-tabs emr-screen-only" role="tablist" aria-label="Các phân hệ bệnh án EMR">
          {resolvedTabs.map((tab) => {
            const isSelected = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`emr-tab-btn ${isSelected ? 'emr-tab-btn--active' : ''}`}
                onClick={() => onSelectTab?.(tab.key)}
              >
                <span className="emr-tab-key">{tab.key}</span>
                <span>{tab.label}</span>
                {tab.badge != null && tab.badge !== '' && (
                  <span className="emr-tab-badge tabular-nums">{tab.badge}</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </header>
  )
}
