import { useParams, Link, useNavigate } from 'react-router-dom'
import { useId, useState } from 'react'
import { DataTable, DetailView, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { RecordStatusBadge, RecordTypeBadge } from '../../shared/ui/StatusBadge.jsx'
import { useResource } from '../../shared/use-resource.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { LabResults, Prescriptions } from './ClinicalResults.jsx'
import { LabRequestsPanel } from './LabRequestsPanel.jsx'
import { RecordAnswersPanel } from '../forms/RecordAnswersPanel.jsx'
import { RecordWorkflow } from './RecordWorkflow.jsx'
import { AdminRecordCancelByIdForm, RecordCancelAction } from './RecordCancelAction.jsx'
import { ClinicalHistory } from './ClinicalHistory.jsx'
import { ContentEditor, VisitCreateForm } from './ClinicalEditor.jsx'
import { LesionHistory } from './LesionHistory.jsx'
import { UasRecordSummary } from './UasSummary.jsx'
import { editorFields } from './editor-fields.js'
import { FieldDetails } from '../../shared/ui/DataView.jsx'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { firstExamField, formatFirstExam } from '../../shared/ui/format-value.js'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { MediaPanel } from '../media/MediaPanel.jsx'
import { useSession } from '../auth/context.js'
import { canActAsTreatingDoctor, hasAllowedAction, isAdminRole, isDoctorRole, isNurseRole } from '../auth/session.js'

const columns = [['ma_ho_so', 'Mã hồ sơ'], ['ma_benh_nhan', 'Mã bệnh nhân'], ['loai_benh_an', 'Loại bệnh án'], ['trang_thai', 'Trạng thái'], firstExamField]

export function CustomRecordCreateForm({ onCreated }) {
  const { session } = useSession()
  const navigate = useNavigate()
  const id = useId()
  const canWrite = canActAsTreatingDoctor(session?.user)
  const canCatalogs = Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'catalogs.read'))
  const templatesState = useResource('/templates?type=BENH_AN&status=DANG_DUNG', { enabled: canWrite && canCatalogs })
  const mutation = useMutation('/medical_records', 'POST', (created) => {
    onCreated?.(created)
    if (created?.medical_record_id) {
      navigate(isDoctorRole(session?.user) ? `/emr/${encodeURIComponent(created.medical_record_id)}` : `/medical-records/${encodeURIComponent(created.medical_record_id)}`)
    }
  }, { kind: 'create' })

  if (!canWrite) return null
  const templates = Array.isArray(templatesState.data?.items) ? templatesState.data.items : []

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      patient_id: String(form.get('patient_id') || '').trim(),
      template_id: String(form.get('template_id') || '').trim(),
    }
    const classFormId = String(form.get('classification_form_id') || '').trim()
    if (classFormId) payload.classification_form_id = classFormId
    mutation.save(payload)
  }

  return (
    <details style={{ marginBottom: '0.85rem' }}>
      <summary>Tạo bệnh án theo mẫu tùy chỉnh cho bệnh nhân đã có</summary>
      <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
        <fieldset disabled={mutation.pending || mutation.requiresReadback}>
          <legend>Tạo bệnh án theo mẫu tùy chỉnh</legend>
          <label htmlFor={`${id}-pid`}>Mã bệnh nhân
            <input id={`${id}-pid`} name="patient_id" required inputMode="numeric" pattern="[1-9][0-9]*" placeholder="VD: 11" />
          </label>
          <label htmlFor={`${id}-tid`}>Chọn mẫu bệnh án
            <select id={`${id}-tid`} name="template_id" required defaultValue="">
              <option value="" disabled>-- Chọn mẫu bệnh án đang phát hành --</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>{tpl.name} ({tpl.code} · v{tpl.version})</option>
              ))}
              <option value="CAP">Mề đay cấp tiêu chuẩn (CAP)</option>
              <option value="MAN">Mề đay mạn tiêu chuẩn (MAN)</option>
            </select>
          </label>
          <label htmlFor={`${id}-cfid`}>Mã phiếu phân loại cần chốt kèm (tùy chọn)
            <input id={`${id}-cfid`} name="classification_form_id" inputMode="numeric" pattern="[1-9][0-9]*" />
          </label>
          <button type="submit">{mutation.pending ? 'Đang tạo hồ sơ…' : 'Tạo bệnh án'}</button>
        </fieldset>
        <MutationStatus mutation={mutation} readback={{
          path: '/medical-records',
          paginated: true,
          mode: 'create',
          idField: 'ma_ho_so',
          columns: [['ma_ho_so', 'Mã hồ sơ'], ['ma_benh_nhan', 'Mã bệnh nhân'], ['loai_benh_an', 'Loại']],
        }} />
      </form>
    </details>
  )
}

export function RecordsPage() {
  const { session } = useSession()
  const id = useId()
  const [status, setStatus] = useState('')
  const [patientId, setPatientId] = useState('')
  const [page, setPage] = useState(1)
  const [applied, setApplied] = useState(null)
  const [revision, setRevision] = useState(0)
  const adminRole = isAdminRole(session?.user)
  const canRead = Boolean(session?.user?.staff_id && hasAllowedAction(session?.user, 'records.read'))
  const canAdminCancel = Boolean(session?.user?.staff_id && hasAllowedAction(session?.user, 'accounts.write'))
  const showEmrLink = isDoctorRole(session?.user)
  const filterPath = !adminRole && applied ? (() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    if (applied.status && applied.status !== 'all') params.set('status', applied.status)
    if (applied.patientId) params.set('patient_id', applied.patientId)
    return `/medical_records/all?${params.toString()}`
  })() : ''
  const filterState = useResource(filterPath, { enabled: Boolean(!adminRole && canRead && filterPath), refreshKey: revision })
  if (adminRole) {
    return (
      <section>
        <h1>Hủy hồ sơ nhầm</h1>
        <p role="status" className="muted">
          Vì nguyên tắc bảo mật dữ liệu lâm sàng, Quản trị viên không xem danh sách hay nội dung hồ sơ bệnh án. Bạn chỉ có thể hủy mềm hồ sơ tạo nhầm khi nhập đúng mã hồ sơ.
        </p>
        {canAdminCancel ? (
          <AdminRecordCancelByIdForm />
        ) : (
          <p role="alert">Tài khoản Quản trị viên hiện chưa được cấp quyền hủy hồ sơ tạo nhầm.</p>
        )}
      </section>
    )
  }
  if (!canRead) {
    return (
      <section>
        <h1>Hồ sơ bệnh án</h1>
        <p role="alert">Bạn không có quyền xem danh sách hồ sơ bệnh án.</p>
      </section>
    )
  }
  const filteredItems = Array.isArray(filterState.data) ? filterState.data : []

  function applyFilters(event) {
    event.preventDefault()
    if (!status && !patientId.trim()) {
      setApplied(null)
      return
    }
    setPage(1)
    setApplied({ status, patientId: patientId.trim() })
    setRevision((value) => value + 1)
  }

  return (
    <section>
      <div className="page-header-row">
        <h1>Hồ sơ bệnh án</h1>
        {showEmrLink && <Link className="button-link" to="/emr">Mở Bàn khám EMR</Link>}
      </div>
      <CustomRecordCreateForm onCreated={() => setRevision((v) => v + 1)} />
      {!showEmrLink && (
        <p role="status" className="muted">
          Hồ sơ bệnh án chỉ hiển thị cho bác sĩ trực tiếp phụ trách phiên khám.
          {isNurseRole(session?.user) ? <> Điều dưỡng theo dõi ca chờ tại <Link to="/consultations/queue">Hàng đợi khám</Link>.</> : null}
        </p>
      )}
      {canRead && (
        <form onSubmit={applyFilters} className="filters" style={{ marginBottom: '0.85rem' }}>
          <label htmlFor={`${id}-status`}>Trạng thái
            <select id={`${id}-status`} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Mặc định (hồ sơ được phân công)</option>
              <option value="all">Tất cả trạng thái hiệu lực</option>
              <option value="pending">Chờ tiếp nhận</option>
              <option value="in_progress">Đang khám</option>
              <option value="completed">Hoàn tất</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </label>
          <label htmlFor={`${id}-pid`}>Mã bệnh nhân (tùy chọn)
            <input id={`${id}-pid`} inputMode="numeric" pattern="[1-9][0-9]*" value={patientId} onChange={(e) => setPatientId(e.target.value.replace(/[^0-9]/g, ''))} placeholder="VD: 11" />
          </label>
          <button type="submit">Lọc hồ sơ</button>
          {applied && (
            <button type="button" className="secondary" onClick={() => { setStatus(''); setPatientId(''); setApplied(null) }}>
              Xóa bộ lọc
            </button>
          )}
        </form>
      )}
      {filterPath ? (
        <>
          <ResourceState {...filterState} />
          {!filterState.loading && !filterState.error && <>
            <DataTable
              title="Danh sách hồ sơ bệnh án"
              items={filteredItems}
              idField="medical_record_id"
              detailBase={showEmrLink ? '/emr' : undefined}
              renderDetails={!showEmrLink ? (row) => (
                <div className="stack-sm">
                  <dl className="detail-grid">
                    <div><dt>Mã hồ sơ</dt><dd>#{row.medical_record_id}</dd></div>
                    <div><dt>Bệnh nhân</dt><dd>{row.patient_name || '—'} (#{row.patient_id})</dd></div>
                    <div><dt>Loại hồ sơ</dt><dd>{formatEnumDisplay(null, row.record_type)}</dd></div>
                    <div><dt>Trạng thái</dt><dd><RecordStatusBadge status={row.status} /></dd></div>
                    <div><dt>Bác sĩ phụ trách</dt><dd>{row.assigned_doctor_id ? `#${row.assigned_doctor_id}` : 'Chưa phân công'}</dd></div>
                    <div><dt>Mẫu ban đầu</dt><dd>{row.template_name || (row.template_id ? `#${row.template_id}` : '—')}</dd></div>
                    <div><dt>Khám lần đầu</dt><dd>{formatFirstExam(row.thoi_diem_kham_lan_dau, row.ngay_kham_lan_dau)}</dd></div>
                    <div><dt>Dặn dò mới nhất</dt><dd>{row.instructions || '—'}</dd></div>
                  </dl>
                  {canAdminCancel && (
                    <RecordCancelAction
                      record={{ ma_ho_so: row.medical_record_id, trang_thai: row.status }}
                      adminMode
                      onCancelled={() => setRevision((v) => v + 1)}
                    />
                  )}
                </div>
              ) : undefined}
              columns={[
                ['medical_record_id', 'Mã hồ sơ'],
                ['patient_id', 'Mã bệnh nhân'],
                ['patient_name', 'Tên bệnh nhân'],
                ['record_type', 'Loại'],
                ['status', 'Trạng thái'],
                ['assigned_doctor_id', 'Mã bác sĩ'],
                firstExamField,
              ]}
            />
            {(page > 1 || filteredItems.length >= 20) && (
              <div className="pagination">
                <button type="button" disabled={page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Trang trước</button>
                <span>Trang {page}</span>
                <button type="button" disabled={filteredItems.length < 20} onClick={() => setPage((v) => v + 1)}>Trang sau</button>
              </div>
            )}
          </>}
        </>
      ) : (
        <RemoteTable path="/medical-records" refreshKey={revision} idField="ma_ho_so" detailBase={showEmrLink ? '/emr' : undefined} columns={columns} />
      )}
    </section>
  )
}
export function RecordPage() {
  const { id } = useParams()
  return <RecordDetail key={id} id={id} />
}
function RecordDetail({ id }) {
  const { session } = useSession()
  const navigate = useNavigate()
  const adminRole = isAdminRole(session?.user)
  const can = (action) => hasAllowedAction(session?.user, action)
  const canDoctorWrite = canActAsTreatingDoctor(session?.user)
  const showEmrLink = isDoctorRole(session?.user)
  const [notice, setNotice] = useState('')
  const [visitsRevision, setVisitsRevision] = useState(0)
  const [attachmentRevision, setAttachmentRevision] = useState(0)
  const path = `/medical-records/${encodeURIComponent(id)}`
  const recovery = useMutationRecovery(path)
  const visitLatch = recovery.forKey('record:create-visit')
  if (adminRole) {
    return (
      <section>
        <Link className="page-back-link" to="/medical-records">← Hủy hồ sơ nhầm</Link>
        <h1>Hủy hồ sơ nhầm</h1>
        <p role="status" className="muted">
          Vì nguyên tắc bảo mật dữ liệu lâm sàng, Quản trị viên không xem chi tiết nội dung hồ sơ bệnh án. Bạn chỉ có thể hủy mềm hồ sơ tạo nhầm theo mã hồ sơ bên dưới.
        </p>
        {can('accounts.write') ? (
          <AdminRecordCancelByIdForm initialRecordId={id} />
        ) : (
          <p role="alert">Tài khoản Quản trị viên hiện chưa được cấp quyền hủy hồ sơ tạo nhầm.</p>
        )}
      </section>
    )
  }
  if (!session?.user?.staff_id || !can('records.read')) {
    return (
      <section>
        <Link className="page-back-link" to="/medical-records">← Danh sách hồ sơ</Link>
        <h1>Chi tiết hồ sơ</h1>
        <p role="alert">Bạn không có quyền xem chi tiết hồ sơ bệnh án.</p>
      </section>
    )
  }
  if (!showEmrLink) {
    const sheetPath = `/medical_records/${encodeURIComponent(id)}`
    return (
      <section>
        <Link className="page-back-link" to="/medical-records">← Danh sách hồ sơ</Link>
        <h1>Thông tin hành chính hồ sơ</h1>
        {notice && <p role="status">{notice}</p>}
        <DetailView
          path={sheetPath}
          fields={[
            ['medical_record_id', 'Mã hồ sơ'],
            ['patient_id', 'Mã bệnh nhân'],
            ['assigned_doctor_id', 'Bác sĩ phụ trách'],
            ['record_type', 'Loại hồ sơ'],
            ['template_name', 'Mẫu ban đầu'],
            ['status', 'Trạng thái'],
            firstExamField,
            ['instructions', 'Dặn dò mới nhất'],
          ]}
        >
          {(sheetRecord) => can('accounts.write') ? (
            <RecordCancelAction
              record={{ ma_ho_so: sheetRecord.medical_record_id, trang_thai: sheetRecord.status }}
              adminMode
              onCancelled={() => navigate('/medical-records', { replace: true })}
            />
          ) : null}
        </DetailView>
      </section>
    )
  }
  return <section><Link className="page-back-link" to="/medical-records">← Danh sách hồ sơ</Link><div className="page-header-row"><h1>Chi tiết hồ sơ</h1>{showEmrLink && <Link className="button-link" to={`/emr/${encodeURIComponent(id)}`}>Mở Bàn khám EMR</Link>}</div>
    {notice && <p role="status">{notice}</p>}
    <DetailView path={path} fields={[...columns, ['thoi_diem_huy', 'Thời điểm hủy'], ['ly_do_huy', 'Lý do hủy'], ['chan_doan_ban_dau_phong_kham', 'Chẩn đoán ban đầu'], ['ngay_bat_dau_dieu_tri_ngoai_tru', 'Bắt đầu điều trị ngoại trú'], ['ngay_ket_thuc_dieu_tri_ngoai_tru', 'Kết thúc điều trị ngoại trú'], ['chi_tiet.chan_doan_chinh', 'Chẩn đoán chính đã ghi nhận (mạn)'], ['chi_tiet.nhap_vien', 'Nhập viện đã ghi nhận (cấp)']]}>
      {(record, reload) => <>
      <SectionJumpBar
        badges={<>
          <span className="badge badge-neutral tabular-nums">Hồ sơ #{record.ma_ho_so}</span>
          <RecordTypeBadge type={record.loai_benh_an} />
          <RecordStatusBadge status={record.trang_thai} />
        </>}
        sections={[
          { id: 'rec-workflow', label: 'Xử lý & Nội dung đã lưu' },
          { id: 'rec-visits', label: 'Bệnh án & Phiên khám' },
          (can('prescriptions.read') || can('labs.read')) && { id: 'rec-rx-labs', label: 'Đơn thuốc & Cận lâm sàng' },
          { id: 'rec-forms-media', label: 'Biểu mẫu & Tệp ảnh' },
          record.loai_benh_an === 'MAN' && { id: 'rec-uas-lesions', label: 'UAS7 & Tổn thương da' },
        ]}
      />
      <div id="rec-workflow" className="jump-section">
        <details><summary>Nội dung bệnh án đã lưu</summary><FieldDetails record={record} fields={Object.entries(editorFields.hosobenhan).map(([field, definition]) => [field, definition.label, { type: definition.type }])} />
          {record.loai_benh_an === 'TUY_CHINH' ? (
            <p role="status">Bệnh án theo mẫu động (Mẫu ban đầu #{record.ma_mau_ban_dau || '—'}). Dữ liệu chuyên môn lưu tại mục Biểu mẫu động bên dưới.</p>
          ) : (
            <FieldDetails record={record.chi_tiet} fields={Object.entries(editorFields[record.loai_benh_an === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman']).map(([field, definition]) => [field, definition.label, { type: definition.type }])} />
          )}
        </details>
        <RecordWorkflow record={record} onChanged={(status, options) => {
          setNotice(status === 'completed' ? 'Đã hoàn tất hồ sơ.' : status === 'in_progress' ? 'Đã bắt đầu khám.' : '')
          return reload(options)
        }} />
        {can('accounts.write') ? (
          <RecordCancelAction
            record={record}
            adminMode
            onCancelled={() => navigate('/medical-records', { replace: true })}
          />
        ) : (
          <RecordCancelAction record={record} onCancelled={() => {
            setNotice('Đã hủy hồ sơ.')
            return reload()
          }} />
        )}
      </div>
      <div id="rec-visits" className="jump-section">
        {canDoctorWrite && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai) && <>
          <ContentEditor
            title="Nhập và sửa bệnh án"
            path={`${path}/content`}
            reload={reload}
            expectedIdField="ma_ho_so"
            expectedId={record.ma_ho_so}
            groups={record.loai_benh_an === 'TUY_CHINH'
              ? [{ key: 'record', table: 'hosobenhan', label: 'Thông tin chung', initial: record }]
              : [
                { key: 'record', table: 'hosobenhan', label: 'Thông tin chung', initial: record },
                { key: 'detail', table: record.loai_benh_an === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman', label: 'Bệnh án cấp/mạn', initial: record.chi_tiet },
              ]}
          />
          <VisitCreateForm recordPath={path} reload={() => setVisitsRevision((value) => value + 1)} recovery={visitLatch} />
        </>}
        <RemoteTable title="Phiên khám" path={`${path}/visits`} refreshKey={visitsRevision} idField="ma_phien_kham" detailBase={`${path}/visits`} columns={[
          ['ma_phien_kham', 'Mã phiên'], ['ngay_kham', 'Ngày khám'], ['lan_kham_thu', 'Lần khám'], ['ma_bac_si', 'Mã bác sĩ'], ['ma_phong_kham', 'Mã phòng'], ['ngay_hen_tai_kham', 'Hẹn tái khám'],
        ]} />
        <ClinicalHistory recordPath={path} type={record.loai_benh_an} writable={canDoctorWrite && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} />
      </div>
      {(can('prescriptions.read') || can('labs.read')) && <div id="rec-rx-labs" className="jump-section">
        {can('prescriptions.read') && <Prescriptions recordPath={path} canCancel={Boolean(canDoctorWrite && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai))} recovery={recovery} />}
        {can('labs.read') && <>
          <LabRequestsPanel recordId={record.ma_ho_so} recordType={record.loai_benh_an} writable={Boolean(canDoctorWrite && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai))} />
          <LabResults recordPath={path} />
        </>}
      </div>}
      <div id="rec-forms-media" className="jump-section">
        <RecordAnswersPanel
          recordId={record.ma_ho_so}
          recordType={record.loai_benh_an}
          initialTemplateId={record.ma_mau_ban_dau}
          writable={Boolean(canDoctorWrite && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai))}
        />
        {can('media.read') && <MediaPanel key={id} recordPath={path} writable={can('media.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} canAnalyzeAi={canDoctorWrite} recovery={recovery.forKey('record:media')} onAttachmentsChanged={() => setAttachmentRevision((value) => value + 1)} />}
      </div>
      {record.loai_benh_an === 'MAN' && <div id="rec-uas-lesions" className="jump-section">
        {can('uas.read') && <UasRecordSummary recordPath={path} />}
        <LesionHistory recordPath={path} writable={can('lesions.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} attachmentRevision={attachmentRevision} recovery={recovery} />
      </div>}
      </>}
    </DetailView>
  </section>
}
