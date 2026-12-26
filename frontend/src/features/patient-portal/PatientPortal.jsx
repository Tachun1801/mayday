import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useSession } from '../auth/context.js'
import { isSessionActive, hasAllowedAction, sessionHome } from '../auth/session.js'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { useWorkspaceCounters } from '../../shared/use-workspace-counters.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { FieldDetails, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { firstExamField } from '../../shared/ui/format-value.js'
import { AppIcon } from '../../shared/ui/icons.jsx'
import { UserAvatarBadge } from '../../shared/ui/UserAvatarBadge.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { RecordStatusBadge, RecordTypeBadge } from '../../shared/ui/StatusBadge.jsx'
import { Prescriptions, LabResults } from '../medical-records/ClinicalResults.jsx'
import { LabRequestsPanel } from '../medical-records/LabRequestsPanel.jsx'
import { RecordAnswersPanel } from '../forms/RecordAnswersPanel.jsx'
import { UasRecordSummary } from '../medical-records/UasSummary.jsx'
import { RecordCancelAction } from '../medical-records/RecordCancelAction.jsx'
import { MediaPanel } from '../media/MediaPanel.jsx'
import { PatientConsultationPage, PatientSelfReportSection } from './PatientConsultationPage.jsx'
import { PatientLesions } from './PatientLesions.jsx'
import { PatientScreeningPage } from './PatientScreeningPage.jsx'
import { PatientCarePrintSheet } from './PatientCarePrintSheet.jsx'
import { aasSeverityPillTone, activeRecord, ownRecord, recordStatus } from './portal.js'

export function PatientWorkspace({ countersOverride = null }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { session, signOut } = useSession()
  const [menuOpen, setMenuOpen] = useState(false)
  const activePatient = isSessionActive(session) && Boolean(session?.user?.patient_id)
  const counters = useWorkspaceCounters(countersOverride, { enabled: activePatient })
  if (!isSessionActive(session)) return <Navigate to="/login" replace state={{ from: location }} />
  if (!session.user.patient_id) return <Navigate to={sessionHome(session.user)} replace />
  return (
    <div className="workspace patient-workspace">
      <aside className="workspace-topbar">
        <div className="brand-row">
          <Link className="brand" to="/portal" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><AppIcon name="brand" size={18} /></span>
            <span>DrMayDay</span>
          </Link>
          <button
            type="button"
            className="secondary mobile-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="patient-sidebar-drawer"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? 'Đóng menu' : 'Menu'}
          </button>
        </div>
        <div id="patient-sidebar-drawer" className={`sidebar-drawer ${menuOpen ? 'is-open' : ''}`} onClick={(event) => { if (event.target.closest('a')) setMenuOpen(false) }}>
          <nav aria-label="Điều hướng bệnh nhân">
            <span className="nav-group-title">Theo dõi sức khỏe</span>
            <NavLink to="/portal" end><AppIcon name="home" />Tổng quan</NavLink>
            <NavLink to="/portal/consultations/new"><AppIcon name="plus" />Khai báo</NavLink>
            <NavLink to="/portal/records"><AppIcon name="records" />Hồ sơ của tôi</NavLink>
            <NavLink to="/portal/uas"><AppIcon name="uas" />Nhật ký UAS</NavLink>
            <NavLink to="/portal/screening"><AppIcon name="alert" />Sàng lọc</NavLink>
            <span className="nav-group-title">Cá nhân</span>
            <NavLink to="/portal/notifications">
              <AppIcon name="notifications" />
              Thông báo
              {counters.unread_notifications > 0 && (
                <span className="nav-count-badge">{counters.unread_notifications}</span>
              )}
            </NavLink>
            <NavLink to="/portal/profile"><AppIcon name="profile" />Tài khoản</NavLink>
          </nav>
          <div className="sidebar-footer">
            <div className="user-badge-card user-badge-with-avatar">
              <UserAvatarBadge fullName={session.user.full_name} hasAvatar={Boolean(session.user.has_avatar)} token={session.token} revision={session.user.avatar_revision || 0} />
              <div className="user-badge-meta">
                <p className="eyebrow">Góc sức khỏe của bạn</p>
                <p className="user-badge-name">{session.user.full_name}</p>
              </div>
            </div>
            {session.user.staff_id && (
              <Link className="workspace-switch-link" to={sessionHome(session.user)} title="Chuyển sang khu vực nhân viên">
                <AppIcon name="switch" size={16} />
                <span>Chuyển sang khu vực nhân viên</span>
              </Link>
            )}
            <button type="button" className="secondary topbar-logout-btn" onClick={() => { signOut(); navigate('/login', { replace: true, state: null }) }}>Đăng xuất</button>
          </div>
        </div>
      </aside>
      <main id="main-content"><Outlet /></main>
    </div>
  )
}

export function PatientTodayDashboard({ dashboard, error = '', onRetry = null }) {
  if (error) {
    return (
      <div className="error" role="alert" style={{ marginBottom: '0.9rem' }}>
        <p style={{ margin: 0 }}>Không tải được bảng tóm tắt hôm nay: {error}</p>
        {onRetry && <button type="button" className="secondary" style={{ marginTop: '0.45rem' }} onClick={onRetry}>Thử tải lại</button>}
      </div>
    )
  }
  if (!dashboard || typeof dashboard.today !== 'string') return null
  const uas = dashboard.uas_today || {}
  const aas = dashboard.aas_today || {}
  const cycle = uas.active_cycle || null
  const summaryRecords = Array.isArray(dashboard.records_summary) ? dashboard.records_summary : []
  const activeRecordsCount = summaryRecords.filter((r) => r.trang_thai === 'draft' || r.trang_thai === 'in_progress').length
  const nextFollowUp = Array.isArray(dashboard.upcoming_follow_ups) ? dashboard.upcoming_follow_ups[0] : null
  const uasHref = dashboard.active_man_record_id
    ? `/portal/uas?record=${encodeURIComponent(dashboard.active_man_record_id)}`
    : '/portal/uas'

  return (
    <div className="portal-today-grid" aria-label="Bảng theo dõi sức khỏe hôm nay">
      <article className="emr-card" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
          <strong>Nhật ký mề đay hôm nay ({dashboard.today})</strong>
          <span className={`emr-metric-pill ${uas.scored_today ? 'emr-metric-pill--ok' : 'emr-metric-pill--warn'}`}>
            {uas.scored_today ? `Đã ghi (${uas.entry?.diem_uas_ngay ?? 0}/6)` : 'Chưa chấm điểm'}
          </span>
        </div>
        {cycle ? (
          <div>
            <small style={{ color: 'var(--dm-text-muted)' }}>
              Chu kỳ 7 ngày #{cycle.cycle_id} ({cycle.ngay_bat_dau} → {cycle.ngay_ket_thuc}) · Đã ghi {cycle.days_recorded}/7 ngày
            </small>
            <div className="uas-cycle-dots" aria-label={`Tiến độ chu kỳ ${cycle.days_recorded} trên 7 ngày`}>
              {Array.from({ length: 7 }, (_, i) => (
                <span
                  key={i}
                  className={`uas-cycle-dot ${i < cycle.days_recorded ? 'uas-cycle-dot--filled' : ''}`}
                >
                  {i + 1}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <p style={{ fontSize: '0.83rem', margin: '0.3rem 0 0' }}>
            {dashboard.active_man_record_id
              ? `Hồ sơ mề đay mạn đang theo dõi: #${dashboard.active_man_record_id}.`
              : 'Ghi nhận triệu chứng hằng ngày khi bạn có hồ sơ mề đay mạn.'}
          </p>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.55rem', fontSize: '0.8rem' }}>
          <span className={`emr-metric-pill emr-metric-pill--${aas.scored_today ? aasSeverityPillTone(aas.entry?.diem_aas_ngay) : 'warn'}`}>
            {aas.scored_today
              ? `AAS hôm nay: ${aas.entry?.diem_aas_ngay ?? 0} điểm`
              : 'Nhật ký phù mạch (AAS): chưa ghi hôm nay'}
          </span>
          {summaryRecords.length > 0 && (
            <span className="badge badge-neutral">
              Hồ sơ đang theo dõi: {activeRecordsCount} / {summaryRecords.length} hồ sơ
            </span>
          )}
        </div>
        {(!uas.scored_today || !aas.scored_today) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.65rem' }}>
            {!uas.scored_today && <Link className="button-link" to={uasHref}>Ghi điểm UAS hôm nay →</Link>}
            {!aas.scored_today && <Link className="button-link secondary" to={`${uasHref}#puas-aas`}>Ghi nhật ký AAS →</Link>}
          </div>
        )}
      </article>

      <article className="emr-card" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
          <strong>Lịch hẹn tái khám sắp tới</strong>
          {nextFollowUp && nextFollowUp.days_until != null && (
            <span className="emr-metric-pill emr-metric-pill--info">
              {nextFollowUp.days_until === 0 ? 'Hôm nay' : `Còn ${nextFollowUp.days_until} ngày`}
            </span>
          )}
        </div>
        {nextFollowUp ? (
          <div style={{ fontSize: '0.85rem' }}>
            <div>
              Ngày hẹn: <strong className="tabular-nums">{nextFollowUp.ngay_hen_tai_kham}</strong>
              {nextFollowUp.doctor_name ? ` · ${nextFollowUp.doctor_name}` : ''} (Hồ sơ #{nextFollowUp.record_id})
            </div>
            {Array.isArray(nextFollowUp.stop_instructions) && nextFollowUp.stop_instructions.length > 0 && (
              <div className="emr-alert emr-alert--warn" style={{ marginTop: '0.5rem', marginBottom: 0, padding: '0.5rem 0.7rem' }} role="status">
                <strong>⚠ Lưu ý ngừng thuốc trước tái khám / xét nghiệm:</strong>
                <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.1rem' }}>
                  {nextFollowUp.stop_instructions.map((s, idx) => (
                    <li key={idx}>
                      <strong>{s.thuoc_can_ngung}</strong>
                      {s.thoi_gian_ngung_ngay != null ? ` — ngừng trước ${s.thoi_gian_ngung_ngay} ngày` : ''}
                      {s.ngung_tu_ngay ? ` (từ ${s.ngung_tu_ngay})` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p style={{ fontSize: '0.83rem', margin: '0.3rem 0 0', color: 'var(--dm-text-muted)' }}>
            Hiện chưa có lịch hẹn tái khám mới được đặt trên hồ sơ của bạn.
          </p>
        )}
      </article>
    </div>
  )
}

export function PatientHome() {
  const { session } = useSession()
  const dashState = useResource('/patient-portal/dashboard', { enabled: Boolean(session?.user?.patient_id) })
  return <section className="patient-home"><p className="eyebrow">DrMayDay · Chăm sóc cùng bạn</p><h1>Xin chào, {session.user.full_name}</h1>
    <PatientTodayDashboard dashboard={dashState.data} error={dashState.error} onRetry={dashState.retry} />
    <div className="portal-cards">
      <Link to="/portal/consultations/new">
        <div>
          <span className="portal-card-icon"><AppIcon name="plus" size={20} /></span>
          <h2>Gửi khai báo và ảnh vết thương</h2>
          <p>Điền thông tin khởi phát, tiền sử cá nhân và gửi ảnh tổn thương da để bác sĩ tiếp nhận.</p>
        </div>
        <span className="portal-cta">Bắt đầu khai báo →</span>
      </Link>
      <Link to="/portal/uas" className="portal-card-primary">
        <div>
          <span className="portal-card-icon"><AppIcon name="uas" size={20} /></span>
          <h2>Nhật ký UAS hôm nay</h2>
          <p>Ghi điểm sẩn phù và độ ngứa khi bạn có hồ sơ mề đay mạn đang theo dõi.</p>
        </div>
        <span className="portal-cta">Mở nhật ký →</span>
      </Link>
      <Link to="/portal/screening" className="portal-card-alert">
        <div>
          <span className="portal-card-icon"><AppIcon name="alert" size={20} /></span>
          <h2>Sàng lọc báo động đỏ</h2>
          <p>Kiểm tra nhanh 4 dấu hiệu cảnh báo cấp tính và xem hướng dẫn xử trí kịp thời.</p>
        </div>
        <span className="portal-cta">Mở sàng lọc →</span>
      </Link>
      <Link to="/portal/records">
        <div>
          <span className="portal-card-icon"><AppIcon name="records" size={20} /></span>
          <h2>Hồ sơ của tôi</h2>
          <p>Xem các lần khám, lời dặn của bác sĩ, đơn thuốc, kết quả xét nghiệm và ảnh đã lưu.</p>
        </div>
        <span className="portal-cta">Mở hồ sơ →</span>
      </Link>
      <Link to="/portal/notifications">
        <div>
          <span className="portal-card-icon"><AppIcon name="notifications" size={20} /></span>
          <h2>Hộp thông báo</h2>
          <p>Xem nhắc tái khám, cập nhật đơn thuốc, kết quả xét nghiệm và đánh dấu đã đọc.</p>
        </div>
        <span className="portal-cta">Mở thông báo →</span>
      </Link>
      <Link to="/portal/profile">
        <div>
          <span className="portal-card-icon"><AppIcon name="profile" size={20} /></span>
          <h2>Thông tin cá nhân</h2>
          <p>Cập nhật thông tin liên hệ, thẻ BHYT, người liên hệ và đổi mật khẩu tài khoản.</p>
        </div>
        <span className="portal-cta">Mở tài khoản →</span>
      </Link>
    </div>
  </section>
}

export function PatientRecords() {
  const { session } = useSession()
  return <section>
    <div className="quick-actions" style={{ marginTop: 0 }}>
      <div className="quick-action-card primary-tile">
        <span className="quick-action-icon"><AppIcon name="plus" /></span>
        <div>
          <Link to="/portal/consultations/new">Gửi khai báo và ảnh vết thương mới</Link>
          <span className="quick-action-desc">Tạo hồ sơ mới để bác sĩ tiếp nhận thăm khám</span>
        </div>
      </div>
    </div>
    <h1>Hồ sơ của tôi</h1>
    <RemoteTable path={`/patients/${encodeURIComponent(session.user.patient_id)}/medical-records`} idField="ma_ho_so" detailBase="/portal/records" title="Danh sách hồ sơ" columns={[
      ['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại bệnh án'], ['trang_thai', 'Trạng thái'], ['has_visit', 'Đã có bác sĩ nhận'], firstExamField,
    ]} />
  </section>
}

export function PatientRecordPage() {
  const { id } = useParams()
  return <section>
    <div className="emr-screen-only">
      <Link className="page-back-link" to="/portal/records">← Hồ sơ của tôi</Link>
      <h1>Chi tiết hồ sơ</h1>
    </div>
    {/^[1-9]\d{0,18}$/.test(id) ? <PatientRecord key={id} id={id} /> : <p role="alert">Không tìm thấy hồ sơ yêu cầu.</p>}
  </section>
}
function PatientRecord({ id }) {
  const { session } = useSession(), recordPath = `/medical-records/${encodeURIComponent(id)}`
  const state = useResource(recordPath)
  if (state.loading || state.error) return <ResourceState {...state} />
  // Also prevents a dual staff/patient identity from accidentally rendering
  // assigned staff records in the patient's personal workspace.
  if (!ownRecord(state.data, session.user.patient_id)) return <p role="alert">Không tìm thấy hồ sơ của bạn.</p>
  return <PatientRecordContent record={state.data} recordPath={recordPath} reloadRecord={state.refetch} />
}
async function fetchAllPaginated(basePath, token, signal) {
  const all = []
  let page = 1
  const limit = 100
  for (let guard = 0; guard < 20; guard += 1) {
    const sep = basePath.includes('?') ? '&' : '?'
    const res = await requestApi(`${basePath}${sep}page=${page}&limit=${limit}`, { token, signal })
    const items = Array.isArray(res?.items) ? res.items : (Array.isArray(res) ? res : [])
    all.push(...items)
    const total = Number(res?.total ?? all.length)
    if (items.length < limit || all.length >= total) break
    page += 1
  }
  return all
}

function PatientCarePrintRegion({ record, recordPath, printNonce, previewOpen, onClosePreview, onRetryPrint }) {
  const { session } = useSession()
  const [state, setState] = useState({ loading: true, error: '', visits: [], prescriptions: [] })

  useEffect(() => {
    if (!session?.token) return undefined
    const controller = new AbortController()
    let active = true
    Promise.all([
      fetchAllPaginated(`${recordPath}/visits`, session.token, controller.signal),
      fetchAllPaginated(`${recordPath}/prescriptions`, session.token, controller.signal),
    ]).then(([visits, prescriptions]) => {
      if (!active) return
      setState({ loading: false, error: '', visits, prescriptions })
    }).catch((err) => {
      if (!active || controller.signal.aborted) return
      setState({ loading: false, error: err?.message || 'Không thể tải dữ liệu in.', visits: [], prescriptions: [] })
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [recordPath, session?.token, printNonce])

  useEffect(() => {
    if (!previewOpen) return undefined
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClosePreview?.()
      }
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [previewOpen, onClosePreview])

  const hasError = Boolean(state.error)

  return (
    <>
      {previewOpen && (
        <div
          className="dm-modal-backdrop emr-screen-only"
          role="dialog"
          aria-modal="true"
          aria-label="Xem trước phiếu hướng dẫn điều trị A4"
          onClick={(e) => { if (e.target === e.currentTarget) onClosePreview?.() }}
        >
          <div className="dm-modal-card" style={{ width: 'min(880px, 96vw)', maxHeight: '90vh', overflow: 'auto' }}>
            <div className="dm-modal-header">
              <h3 style={{ margin: 0 }}>Xem trước phiếu hướng dẫn điều trị (A4)</h3>
              <div className="confirm-actions-row">
                {!state.loading && !hasError && (
                  <button type="button" onClick={() => window.print()}>In ngay (Ctrl+P)</button>
                )}
                <button type="button" className="secondary" onClick={() => onClosePreview?.()}>Đóng</button>
              </div>
            </div>
            {state.loading && <p role="status">Đang tải thông tin lần khám và đơn thuốc…</p>}
            {hasError && (
              <div className="error" role="alert">
                <p style={{ margin: 0 }}>Không thể tải phiếu vì chưa tải đủ lần khám hoặc đơn thuốc ({state.error}).</p>
                {onRetryPrint && <button type="button" className="secondary" style={{ marginTop: '0.45rem' }} onClick={onRetryPrint}>Thử tải lại</button>}
              </div>
            )}
            {!state.loading && !hasError && (
              <PatientCarePrintSheet
                record={record}
                patientName={session?.user?.full_name || ''}
                patientPhone={session?.user?.phone || ''}
                patientBirthDate={session?.user?.birth_date || ''}
                visits={state.visits}
                prescriptions={state.prescriptions}
                preview
              />
            )}
          </div>
        </div>
      )}
      <PatientCarePrintSheet
        record={record}
        patientName={session?.user?.full_name || ''}
        patientPhone={session?.user?.phone || ''}
        patientBirthDate={session?.user?.birth_date || ''}
        visits={state.visits}
        prescriptions={state.prescriptions}
      />
    </>
  )
}
export function PatientRecordContent({ record, recordPath, reloadRecord = null }) {
  const { session } = useSession()
  const active = activeRecord(record)
  const hasActions = Array.isArray(session?.user?.allowed_actions)
  const mediaWritable = active && (!hasActions || hasAllowedAction(session.user, 'media.write'))
  const lesionsWritable = active && (!hasActions || hasAllowedAction(session.user, 'lesions.write'))
  const [attachmentRevision, setAttachmentRevision] = useState(0)
  const [printMounted, setPrintMounted] = useState(false)
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false)
  const [printNonce, setPrintNonce] = useState(0)
  const recovery = useMutationRecovery(recordPath)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onBeforePrint = () => setPrintMounted(true)
    window.addEventListener('beforeprint', onBeforePrint)
    return () => window.removeEventListener('beforeprint', onBeforePrint)
  }, [])

  return <>
    <div className="emr-screen-only">
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.5rem' }}>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setPrintMounted(true)
            setPrintPreviewOpen(true)
          }}
        >
          In phiếu hướng dẫn điều trị (A4)
        </button>
      </div>
      <SectionJumpBar
        allowToggleAll={Boolean(record.loai_benh_an === 'MAN' || (record.trang_thai === 'draft' && record.has_visit === false))}
        badges={<>
          <span className="badge badge-neutral tabular-nums">Hồ sơ #{record.ma_ho_so}</span>
          <RecordTypeBadge type={record.loai_benh_an} />
          <RecordStatusBadge status={record.trang_thai} />
        </>}
        sections={[
          { id: 'prec-info', label: 'Thông tin & Khai báo' },
          { id: 'prec-visits', label: 'Lần khám & Lời dặn' },
          { id: 'prec-rx-labs', label: 'Đơn thuốc & Xét nghiệm' },
          { id: 'prec-media', label: 'Biểu mẫu & Ảnh' },
          record.loai_benh_an === 'MAN' && { id: 'prec-uas-lesions', label: 'UAS7 & Tổn thương' },
        ]}
      />
      <div id="prec-info" className="jump-section">
        <p role="status">{recordStatus(record.trang_thai, record.has_visit)}{record.trang_thai === 'completed' ? '. Hồ sơ chỉ được xem.' : ''}</p>
        <RecordCancelAction record={record} onCancelled={reloadRecord} />
        <FieldDetails record={record} fields={[
          ['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại bệnh án'], firstExamField,
          ['ngay_bat_dau_dieu_tri_ngoai_tru', 'Bắt đầu điều trị ngoại trú'], ['ngay_ket_thuc_dieu_tri_ngoai_tru', 'Kết thúc điều trị ngoại trú'],
          ...(record.trang_thai === 'cancelled'
            ? [['thoi_diem_huy', 'Thời điểm hủy'], ['ly_do_huy', 'Lý do hủy']]
            : []),
        ]} />
        {record.loai_benh_an !== 'TUY_CHINH' && (
          <PatientSelfReportSection record={record} recordPath={recordPath} reloadRecord={reloadRecord} />
        )}
      </div>
      <div id="prec-visits" className="jump-section">
        <RemoteTable title="Các lần khám và lời dặn" path={`${recordPath}/visits`} idField="ma_phien_kham" columns={[
          ['lan_kham_thu', 'Lần khám'], ['ngay_kham', 'Ngày khám'], ['ngay_hen_tai_kham', 'Ngày hẹn tái khám'],
        ]} renderDetails={(visit) => <FieldDetails record={visit} fields={[
          ['tom_tat_buoi_kham', 'Tóm tắt buổi khám'], ['dan_do', 'Lời dặn của bác sĩ'], ['huong_xu_tri_lan_sau', 'Hướng xử trí lần sau đã ghi nhận'],
        ]} />} />
      </div>
      <div id="prec-rx-labs" className="jump-section">
        <Prescriptions recordPath={recordPath} />
        <LabRequestsPanel recordId={record.ma_ho_so} recordType={record.loai_benh_an} writable={false} />
        <LabResults recordPath={recordPath} />
      </div>
      <div id="prec-media" className="jump-section">
        <RecordAnswersPanel
          recordId={record.ma_ho_so}
          recordType={record.loai_benh_an}
          initialTemplateId={record.ma_mau_ban_dau}
          writable={Boolean(active && record.loai_benh_an !== 'TUY_CHINH' && (!hasActions || hasAllowedAction(session.user, 'records.write')))}
        />
        <MediaPanel
          key={recordPath}
          recordPath={recordPath}
          writable={mediaWritable}
          canAnalyzeAi={false}
          showUploaderRoleBadge={true}
          recovery={recovery.forKey('media')}
          onAttachmentsChanged={() => setAttachmentRevision((value) => value + 1)}
        />
      </div>
      {record.loai_benh_an === 'MAN' && <div id="prec-uas-lesions" className="jump-section">
        <UasRecordSummary recordPath={recordPath} />
        <PatientLesions recordPath={recordPath} writable={lesionsWritable} attachmentRevision={attachmentRevision} recovery={recovery} />
      </div>}
    </div>
    {printMounted && (
      <PatientCarePrintRegion
        record={record}
        recordPath={recordPath}
        printNonce={printNonce}
        previewOpen={printPreviewOpen}
        onClosePreview={() => setPrintPreviewOpen(false)}
        onRetryPrint={() => setPrintNonce((n) => n + 1)}
      />
    )}
  </>
}

export { PatientConsultationPage, PatientScreeningPage }
