import { useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useParams } from 'react-router-dom'
import { useSession } from '../auth/context.js'
import { isSessionActive, hasAllowedAction, sessionHome } from '../auth/session.js'
import { useResource } from '../../shared/use-resource.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { FieldDetails, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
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
import { activeRecord, ownRecord, recordStatus } from './portal.js'

export function PatientWorkspace() {
  const { session, signOut } = useSession()
  const [menuOpen, setMenuOpen] = useState(false)
  if (!isSessionActive(session)) return <Navigate to="/login" replace />
  if (!session.user.patient_id) return <Navigate to={sessionHome(session.user)} replace />
  return (
    <div className="workspace patient-workspace">
      <aside>
        <div className="sidebar-top">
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
          <div className="user-badge-card user-badge-with-avatar">
            <UserAvatarBadge fullName={session.user.full_name} hasAvatar={Boolean(session.user.has_avatar)} token={session.token} revision={session.user.avatar_revision || 0} />
            <div>
              <p className="eyebrow">Góc sức khỏe của bạn</p>
              <p className="user-badge-name">{session.user.full_name}</p>
            </div>
          </div>
        </div>
        <div id="patient-sidebar-drawer" className={`sidebar-drawer ${menuOpen ? 'is-open' : ''}`} onClick={(event) => { if (event.target.closest('a')) setMenuOpen(false) }}>
          <nav aria-label="Điều hướng bệnh nhân">
            <span className="nav-group-title">Theo dõi sức khỏe</span>
            <NavLink to="/portal" end><AppIcon name="home" />Tổng quan</NavLink>
            <NavLink to="/portal/consultations/new"><AppIcon name="plus" />Gửi khai báo mới</NavLink>
            <NavLink to="/portal/records"><AppIcon name="records" />Hồ sơ của tôi</NavLink>
            <NavLink to="/portal/uas"><AppIcon name="uas" />Nhật ký UAS</NavLink>
            <NavLink to="/portal/screening"><AppIcon name="alert" />Sàng lọc báo động đỏ</NavLink>
            <span className="nav-group-title">Cá nhân</span>
            <NavLink to="/portal/notifications"><AppIcon name="notifications" />Thông báo</NavLink>
            <NavLink to="/portal/profile"><AppIcon name="profile" />Tài khoản của tôi</NavLink>
          </nav>
          <div className="sidebar-footer">
            {session.user.staff_id && (
              <p><Link className="workspace-switch-link" to="/patients"><AppIcon name="switch" size={16} />Chuyển sang khu vực nhân viên</Link></p>
            )}
            <button type="button" className="secondary" onClick={signOut}>Đăng xuất</button>
          </div>
        </div>
      </aside>
      <main id="main-content"><Outlet /></main>
    </div>
  )
}

export function PatientHome() {
  const { session } = useSession()
  return <section className="patient-home"><p className="eyebrow">DrMayDay · Chăm sóc cùng bạn</p><h1>Xin chào, {session.user.full_name}</h1>
    <p>Theo dõi hồ sơ và ghi nhận triệu chứng hằng ngày để chuẩn bị tốt nhất cho lần trao đổi tiếp theo với bác sĩ.</p>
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
    <p>Bạn có thể gửi khai báo trực tuyến để vào hàng đợi bác sĩ tiếp nhận, hoặc cung cấp tên đăng nhập cùng số điện thoại khi đến cơ sở y tế.</p>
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
    <p>Chỉ hiển thị hồ sơ thuộc tài khoản bệnh nhân của bạn. Thông tin khám và đơn thuốc do cơ sở y tế ghi nhận.</p>
    <RemoteTable path={`/patients/${encodeURIComponent(session.user.patient_id)}/medical-records`} idField="ma_ho_so" detailBase="/portal/records" title="Danh sách hồ sơ" columns={[
      ['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại CAP: cấp / MAN: mạn'], ['trang_thai', 'Trạng thái'], ['has_visit', 'Đã có bác sĩ nhận'], ['thoi_diem_kham_lan_dau', 'Khám lần đầu'],
    ]} />
  </section>
}

export function PatientRecordPage() {
  const { id } = useParams()
  return <section><Link className="page-back-link" to="/portal/records">← Hồ sơ của tôi</Link><h1>Chi tiết hồ sơ</h1>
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
export function PatientRecordContent({ record, recordPath, reloadRecord = null }) {
  const { session } = useSession()
  const active = activeRecord(record)
  const hasActions = Array.isArray(session?.user?.allowed_actions)
  const mediaWritable = active && (!hasActions || hasAllowedAction(session.user, 'media.write'))
  const lesionsWritable = active && (!hasActions || hasAllowedAction(session.user, 'lesions.write'))
  const [attachmentRevision, setAttachmentRevision] = useState(0)
  const recovery = useMutationRecovery(recordPath)
  return <>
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
        ['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại CAP: cấp / MAN: mạn'], ['thoi_diem_kham_lan_dau', 'Khám lần đầu'],
        ['ngay_bat_dau_dieu_tri_ngoai_tru', 'Bắt đầu điều trị ngoại trú'], ['ngay_ket_thuc_dieu_tri_ngoai_tru', 'Kết thúc điều trị ngoại trú'],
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
      <MediaPanel key={recordPath} recordPath={recordPath} writable={mediaWritable} recovery={recovery.forKey('media')} onAttachmentsChanged={() => setAttachmentRevision((value) => value + 1)} />
    </div>
    {record.loai_benh_an === 'MAN' && <div id="prec-uas-lesions" className="jump-section">
      <UasRecordSummary recordPath={recordPath} />
      <PatientLesions recordPath={recordPath} writable={lesionsWritable} attachmentRevision={attachmentRevision} recovery={recovery} />
    </div>}
  </>
}

export { PatientConsultationPage, PatientScreeningPage }
