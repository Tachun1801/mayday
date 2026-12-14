import { useParams, Link, useNavigate } from 'react-router-dom'
import { useId, useState } from 'react'
import { DataTable, DetailView, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { useResource } from '../../shared/use-resource.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { LabResults, Prescriptions } from './ClinicalResults.jsx'
import { LabRequestsPanel } from './LabRequestsPanel.jsx'
import { RecordAnswersPanel } from '../forms/RecordAnswersPanel.jsx'
import { RecordWorkflow } from './RecordWorkflow.jsx'
import { RecordCancelAction } from './RecordCancelAction.jsx'
import { ClinicalHistory } from './ClinicalHistory.jsx'
import { ContentEditor, VisitCreateForm } from './ClinicalEditor.jsx'
import { LesionHistory } from './LesionHistory.jsx'
import { UasRecordSummary } from './UasSummary.jsx'
import { editorFields } from './editor-fields.js'
import { FieldDetails } from '../../shared/ui/DataView.jsx'
import { MediaPanel } from '../media/MediaPanel.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

const columns = [['ma_ho_so', 'Mã hồ sơ'], ['ma_benh_nhan', 'Mã bệnh nhân'], ['loai_benh_an', 'Loại bệnh án'], ['trang_thai', 'Trạng thái'], ['thoi_diem_kham_lan_dau', 'Khám lần đầu']]

function AllRecordsFilterPanel() {
  const { session } = useSession()
  const id = useId()
  const [status, setStatus] = useState('')
  const [patientId, setPatientId] = useState('')
  const [page, setPage] = useState(1)
  const [applied, setApplied] = useState(null)
  const [revision, setRevision] = useState(0)
  const canRead = Boolean(session?.user?.staff_id && hasAllowedAction(session?.user, 'records.read'))
  const queryPath = applied ? (() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' })
    if (applied.status) params.set('status', applied.status)
    if (applied.patientId) params.set('patient_id', applied.patientId)
    return `/medical_records/all?${params.toString()}`
  })() : ''
  const state = useResource(queryPath, { enabled: Boolean(canRead && queryPath), refreshKey: revision })
  if (!canRead) return null

  function submit(event) {
    event.preventDefault()
    setPage(1)
    setApplied({ status, patientId: patientId.trim() })
    setRevision((value) => value + 1)
  }

  const items = Array.isArray(state.data) ? state.data : []

  return <details><summary>Lọc hồ sơ toàn viện theo trạng thái / bệnh nhân (medrec04)</summary>
    <form onSubmit={submit} className="intake-form">
      <fieldset><legend>Bộ lọc hồ sơ bệnh án</legend>
        <label htmlFor={`${id}-status`}>Trạng thái
          <select id={`${id}-status`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tất cả (ẩn hồ sơ đã hủy)</option>
            <option value="pending">Chờ tiếp nhận (pending)</option>
            <option value="in_progress">Đang khám (in_progress)</option>
            <option value="completed">Hoàn tất (completed)</option>
            <option value="cancelled">Đã hủy (cancelled)</option>
          </select>
        </label>
        <label htmlFor={`${id}-pid`}>Mã bệnh nhân (tùy chọn)<input id={`${id}-pid`} inputMode="numeric" pattern="[1-9][0-9]*" value={patientId} onChange={(e) => setPatientId(e.target.value.replace(/[^0-9]/g, ''))} placeholder="VD: 11" /></label>
        <button type="submit">Lọc hồ sơ</button>
      </fieldset>
    </form>
    {queryPath && <>
      <ResourceState {...state} />
      {!state.loading && !state.error && <>
        <DataTable
          title="Kết quả lọc hồ sơ toàn viện"
          items={items}
          idField="medical_record_id"
          detailBase="/medical-records"
          columns={[
            ['medical_record_id', 'Mã hồ sơ'],
            ['patient_id', 'Mã bệnh nhân'],
            ['patient_name', 'Tên bệnh nhân'],
            ['record_type', 'Loại'],
            ['status', 'Trạng thái'],
            ['assigned_doctor_id', 'Mã bác sĩ'],
          ]}
        />
        {(page > 1 || items.length >= 20) && (
          <div className="pagination">
            <button type="button" disabled={page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Trang trước</button>
            <span>Trang {page}</span>
            <button type="button" disabled={items.length < 20} onClick={() => setPage((v) => v + 1)}>Trang sau</button>
          </div>
        )}
      </>}
    </>}
  </details>
}

export function RecordsPage() {
  return <section><h1>Hồ sơ bệnh án</h1><AllRecordsFilterPanel /><RemoteTable path="/medical-records" idField="ma_ho_so" detailBase="/medical-records" columns={columns} /></section>
}
export function RecordPage() {
  const { id } = useParams()
  return <RecordDetail key={id} id={id} />
}
function RecordDetail({ id }) {
  const { session } = useSession()
  const navigate = useNavigate()
  const can = (action) => hasAllowedAction(session?.user, action)
  const [notice, setNotice] = useState('')
  const [visitsRevision, setVisitsRevision] = useState(0)
  const [attachmentRevision, setAttachmentRevision] = useState(0)
  const path = `/medical-records/${encodeURIComponent(id)}`
  const recovery = useMutationRecovery(path)
  const visitLatch = recovery.forKey('record:create-visit')
  return <section><Link to="/medical-records">← Danh sách hồ sơ</Link><h1>Chi tiết hồ sơ</h1>
    {notice && <p role="status">{notice}</p>}
    <DetailView path={path} fields={[...columns, ['thoi_diem_huy', 'Thời điểm hủy'], ['ly_do_huy', 'Lý do hủy'], ['chan_doan_ban_dau_phong_kham', 'Chẩn đoán ban đầu'], ['ngay_bat_dau_dieu_tri_ngoai_tru', 'Bắt đầu điều trị ngoại trú'], ['ngay_ket_thuc_dieu_tri_ngoai_tru', 'Kết thúc điều trị ngoại trú'], ['chi_tiet.chan_doan_chinh', 'Chẩn đoán chính đã ghi nhận (mạn)'], ['chi_tiet.nhap_vien', 'Nhập viện đã ghi nhận (cấp)']]}>
      {(record, reload) => <>
      <details><summary>Nội dung bệnh án đã lưu</summary><FieldDetails record={record} fields={Object.entries(editorFields.hosobenhan).map(([field, definition]) => [field, definition.label, { type: definition.type }])} />
        <FieldDetails record={record.chi_tiet} fields={Object.entries(editorFields[record.loai_benh_an === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman']).map(([field, definition]) => [field, definition.label, { type: definition.type }])} />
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
      {can('records.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai) && <>
        <ContentEditor title="Nhập và sửa bệnh án" path={`${path}/content`} reload={reload} expectedIdField="ma_ho_so" expectedId={record.ma_ho_so} groups={[
          { key: 'record', table: 'hosobenhan', label: 'Thông tin chung', initial: record },
          { key: 'detail', table: record.loai_benh_an === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman', label: 'Bệnh án cấp/mạn', initial: record.chi_tiet },
        ]} />
        <VisitCreateForm recordPath={path} reload={() => setVisitsRevision((value) => value + 1)} recovery={visitLatch} />
      </>}
      <RemoteTable title="Phiên khám" path={`${path}/visits`} refreshKey={visitsRevision} idField="ma_phien_kham" detailBase={`${path}/visits`} columns={[
        ['ma_phien_kham', 'Mã phiên'], ['ngay_kham', 'Ngày khám'], ['lan_kham_thu', 'Lần khám'], ['ma_bac_si', 'Mã bác sĩ'], ['ma_phong_kham', 'Mã phòng'], ['ngay_hen_tai_kham', 'Hẹn tái khám'],
      ]} />
      <ClinicalHistory recordPath={path} type={record.loai_benh_an} writable={can('records.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} />
      <Prescriptions recordPath={path} canCancel={Boolean(can('records.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai))} recovery={recovery} />
      <LabRequestsPanel recordId={record.ma_ho_so} recordType={record.loai_benh_an} writable={Boolean(can('records.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai))} />
      <LabResults recordPath={path} />
      <RecordAnswersPanel recordId={record.ma_ho_so} writable={Boolean(can('records.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai))} />
      <MediaPanel key={id} recordPath={path} writable={can('media.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} recovery={recovery.forKey('record:media')} onAttachmentsChanged={() => setAttachmentRevision((value) => value + 1)} />
      {record.loai_benh_an === 'MAN' && <>
        <UasRecordSummary recordPath={path} />
        <LesionHistory recordPath={path} writable={can('lesions.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} attachmentRevision={attachmentRevision} recovery={recovery} />
      </>}
      </>}
    </DetailView>
  </section>
}
