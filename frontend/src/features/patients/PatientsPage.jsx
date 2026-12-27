import { useParams, Link, useNavigate } from 'react-router-dom'
import { DetailView, FieldDetails, RemoteTable } from '../../shared/ui/DataView.jsx'
import { firstExamField } from '../../shared/ui/format-value.js'
import { AppIcon } from '../../shared/ui/icons.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { ContentEditor, VisitCreateForm } from '../medical-records/ClinicalEditor.jsx'
import { UasWeeklySeverityCard } from '../medical-records/UasSummary.jsx'
import { UasTrendChart } from '../medical-records/ScoreTrendChart.jsx'
import { DoctorCreatePatientForm, DoctorPatientSearchPanel } from './DoctorPatientTools.jsx'
import { useSession } from '../auth/context.js'
import { canActAsTreatingDoctor, hasAllAllowedActions, hasAllowedAction, isAdminRole, isDoctorRole, isNurseRole } from '../auth/session.js'
import { useState } from 'react'

const columns = [['ma_benh_nhan', 'Mã bệnh nhân'], ['ho_ten', 'Họ tên'], ['so_dien_thoai', 'Số điện thoại'], ['ngay_sinh', 'Ngày sinh'], ['gioi_tinh', 'Giới tính']]
export function PatientsPage() {
  const { session } = useSession()
  const user = session?.user
  const canRead = Boolean(user?.staff_id && hasAllowedAction(user, 'patients.read'))
  const doctorRole = isDoctorRole(user)
  const canDoctorIntake = Boolean(canActAsTreatingDoctor(user) && hasAllAllowedActions(user, ['patients.write', 'records.write']))
  const canNurseViewQueue = Boolean(isNurseRole(user) && hasAllAllowedActions(user, ['patients.write', 'records.write']))
  const canNurseManagePatients = Boolean(isNurseRole(user) && user?.staff_id && hasAllowedAction(user, 'patients.write'))
  if (!canRead) {
    return (
      <section>
        <h1>Bệnh nhân</h1>
        <p role="alert">Bạn không có quyền xem danh sách bệnh nhân.</p>
      </section>
    )
  }
  return (
    <section>
      <h1>Bệnh nhân</h1>
      {canDoctorIntake && (
        <div className="quick-actions quick-actions--compact">
          {!doctorRole && (
            <div className="quick-action-card primary-tile">
              <span className="quick-action-icon"><AppIcon name="queue" /></span>
              <div>
                <Link to="/consultations/queue">Hàng đợi bệnh nhân chờ tiếp nhận</Link>
                <span className="quick-action-desc">Tiếp nhận hồ sơ tự khai từ người bệnh</span>
              </div>
            </div>
          )}
          <div className="quick-action-card">
            <span className="quick-action-icon"><AppIcon name="plus" /></span>
            <div>
              <Link to="/patients/new">Tiếp nhận bệnh nhân mới</Link>
              <span className="quick-action-desc">Mở hồ sơ khám mới trực tiếp tại phòng khám</span>
            </div>
          </div>
          <div className="quick-action-card">
            <span className="quick-action-icon"><AppIcon name="search" /></span>
            <div>
              <Link to="/patients/first-contact">Tiếp nhận tài khoản bệnh nhân lần đầu</Link>
              <span className="quick-action-desc">Tra cứu khớp tên đăng nhập và số điện thoại</span>
            </div>
          </div>
        </div>
      )}
      {canNurseViewQueue && (
        <div className="quick-actions quick-actions--compact">
          <div className="quick-action-card primary-tile">
            <span className="quick-action-icon"><AppIcon name="queue" /></span>
            <div>
              <Link to="/consultations/queue">Theo dõi hàng đợi bệnh nhân chờ khám</Link>
              <span className="quick-action-desc">Xem danh sách hồ sơ tự khai đang chờ bác sĩ tiếp nhận</span>
            </div>
          </div>
        </div>
      )}
      {!canDoctorIntake && (
        <p role="status" className="muted">
          {isNurseRole(user)
            ? 'Danh sách bên dưới hiển thị bệnh nhân có phiên khám của bác sĩ cùng chi nhánh với bạn.'
            : 'Danh sách bên dưới chỉ hiển thị bệnh nhân có phiên khám trực tiếp do tài khoản bác sĩ phụ trách.'}
          {isNurseRole(user) ? <> Điều dưỡng theo dõi ca chờ khám tại <Link to="/consultations/queue">Hàng đợi khám</Link>.</> : null}
          {isAdminRole(user) ? <> Quản trị viên quản lý tài khoản bệnh nhân tại <Link to="/admin">Quản trị</Link>.</> : null}
        </p>
      )}
      {canNurseManagePatients && <DoctorCreatePatientForm showSearchHint={false} />}
      <DoctorPatientSearchPanel />
      <RemoteTable
        path="/patients"
        columns={columns}
        idField="ma_benh_nhan"
        detailBase={canDoctorIntake || isNurseRole(user) ? '/patients' : undefined}
        emptyMessage="Chưa có bệnh nhân nào được phân công trực tiếp."
      />
    </section>
  )
}
export function PatientPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { session } = useSession()
  const [recordsRevision, setRecordsRevision] = useState(0)
  const user = session?.user
  const canRead = Boolean(user?.staff_id && hasAllowedAction(user, 'patients.read'))
  const patientPath = `/patients/${encodeURIComponent(id)}`
  const recovery = useMutationRecovery(patientPath)
  const intakeLatch = recovery.forKey('patient:existing-intake')
  if (!canRead) {
    return (
      <section>
        <Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link>
        <h1>Thông tin bệnh nhân</h1>
        <p role="alert">Bạn không có quyền xem thông tin bệnh nhân.</p>
      </section>
    )
  }
  const canEditPatient = Boolean(user?.staff_id && (isDoctorRole(user) || isNurseRole(user)) && hasAllowedAction(user, 'patients.write'))
  const canCreateIntake = Boolean(canActAsTreatingDoctor(user) && hasAllAllowedActions(user, ['patients.write', 'records.write']))
  const canReadRecords = hasAllowedAction(user, 'records.read')
  const canReadUas = hasAllowedAction(user, 'uas.read')
  return <section><Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link><h1>Thông tin bệnh nhân</h1>
    <DetailView key={id} path={patientPath} fields={[...columns, ['ma_his', 'Mã HIS'], ['nghe_nghiep', 'Nghề nghiệp'], ['dan_toc', 'Dân tộc'], ['dia_chi_tinh_tp', 'Tỉnh/thành phố'], ['dia_chi_xa_phuong', 'Xã/phường']]}>
      {(patient, reload) => <>
      <SectionJumpBar
        allowToggleAll={Boolean(canEditPatient || canCreateIntake)}
        badges={<span className="badge badge-neutral tabular-nums">Mã BN #{patient.ma_benh_nhan}</span>}
        sections={[
          (canEditPatient || canCreateIntake) && { id: 'pt-actions', label: 'Cập nhật & Tạo hồ sơ' },
          canReadRecords && { id: 'pt-records', label: 'Sàng lọc & Hồ sơ bệnh án' },
          canReadUas && { id: 'pt-uas', label: 'Nhật ký & Biểu đồ UAS' },
        ]}
      />
      <div id="pt-actions" className="jump-section">
        {canEditPatient && (
          <ContentEditor title={isNurseRole(user) ? 'Cập nhật thông tin hành chính (bệnh nhân có phiên khám cùng chi nhánh)' : 'Cập nhật thông tin hành chính (yêu cầu còn hồ sơ đang mở)'} path={patientPath} reload={reload} expectedIdField="ma_benh_nhan" expectedId={patient.ma_benh_nhan} groups={[
            { key: 'person', table: 'nguoi', label: 'Thông tin cá nhân', initial: patient },
            { key: 'patient', table: 'benhnhan', label: 'Thông tin bệnh nhân', initial: patient },
          ]} />
        )}
        {canCreateIntake && (
          <VisitCreateForm
            patientPath={patientPath}
            reload={() => setRecordsRevision((value) => value + 1)}
            onCreated={(data) => {
              const targetId = data?.record_id || data?.medical_record_id
              if (!targetId) return
              navigate(isDoctorRole(session?.user) ? `/emr/${encodeURIComponent(targetId)}` : `/medical-records/${encodeURIComponent(targetId)}`)
            }}
            recovery={intakeLatch}
          />
        )}
      </div>
      {canReadRecords && <div id="pt-records" className="jump-section">
        <RemoteTable path={`${patientPath}/red-flag-screenings`} title="Lịch sử sàng lọc báo động đỏ (phản vệ)" idField="ma_luot_sang_loc" columns={[
          ['thoi_diem_hoan_tat', 'Thời điểm sàng lọc'],
          ['co_nguy_co_phan_ve', 'Nguy cơ phản vệ', { type: 'boolean' }],
          ['ket_qua_dieu_huong', 'Điều hướng'],
          ['da_nhan_nut_goi_cap_cuu', 'Đã bấm gọi cấp cứu', { type: 'boolean' }],
        ]} renderDetails={(row) => <FieldDetails record={row} fields={[
          ['co_kho_tho_kho_khe_nghen_hong', 'Khó thở / khò khè / nghẹn họng', { type: 'boolean' }],
          ['co_chong_mat_tuc_nguc_sap_ngat', 'Chóng mặt / tức ngực / sắp ngất', { type: 'boolean' }],
          ['co_sung_moi_luoi_co_hong', 'Sưng môi / lưỡi / cổ họng', { type: 'boolean' }],
          ['co_dau_bung_non_lien_tuc', 'Đau bụng / nôn liên tục', { type: 'boolean' }],
          ['so_dien_thoai_cap_cuu', 'Số điện thoại cấp cứu'],
          ['thoi_diem_nhan_nut_goi', 'Thời điểm bấm gọi'],
        ]} />} />
        <RemoteTable path={`${patientPath}/medical-records`} refreshKey={recordsRevision} title="Lịch sử hồ sơ bệnh án" idField="ma_ho_so" detailBase={isDoctorRole(session?.user) ? '/emr' : '/medical-records'} columns={[
          ['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại bệnh án'], ['trang_thai', 'Trạng thái'], firstExamField,
        ]} />
      </div>}
      {canReadUas && <div id="pt-uas" className="jump-section">
        <RemoteTable path={`${patientPath}/uas`} title="Nhật ký UAS (theo hồ sơ bác sĩ phụ trách)" idField="ma_nhat_ky_uas" columns={[
          ['ngay_cham_diem', 'Ngày'], ['diem_san_phu_hss', 'HSS · Sẩn phù'], ['diem_ngua_iss', 'ISS · Ngứa'], ['diem_uas_ngay', 'UAS ngày'], ['trang_thai_ngay', 'Trạng thái ngày'],
        ]} />
        <div className="chart-summary-grid">
          <UasWeeklySeverityCard patientId={patient.ma_benh_nhan} />
          <UasTrendChart path={`${patientPath}/uas`} />
        </div>
      </div>}
      </>}
    </DetailView>
  </section>
}
