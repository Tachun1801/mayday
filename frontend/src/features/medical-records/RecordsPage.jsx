import { useParams, Link } from 'react-router-dom'
import { useState } from 'react'
import { DetailView, RemoteTable } from '../../shared/ui/DataView.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { LabResults, Prescriptions } from './ClinicalResults.jsx'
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
export function RecordsPage() {
  return <section><h1>Hồ sơ bệnh án</h1><RemoteTable path="/medical-records" idField="ma_ho_so" detailBase="/medical-records" columns={columns} /></section>
}
export function RecordPage() {
  const { id } = useParams()
  return <RecordDetail key={id} id={id} />
}
function RecordDetail({ id }) {
  const { session } = useSession()
  const can = (action) => hasAllowedAction(session?.user, action)
  const [notice, setNotice] = useState('')
  const [visitsRevision, setVisitsRevision] = useState(0)
  const [attachmentRevision, setAttachmentRevision] = useState(0)
  const path = `/medical-records/${encodeURIComponent(id)}`
  const recovery = useMutationRecovery(path)
  const visitLatch = recovery.forKey('record:create-visit')
  return <section><Link to="/medical-records">← Danh sách hồ sơ</Link><h1>Chi tiết hồ sơ</h1>
    {notice && <p role="status">{notice}</p>}
    <DetailView path={path} fields={[...columns, ['chan_doan_ban_dau_phong_kham', 'Chẩn đoán ban đầu'], ['ngay_bat_dau_dieu_tri_ngoai_tru', 'Bắt đầu điều trị ngoại trú'], ['ngay_ket_thuc_dieu_tri_ngoai_tru', 'Kết thúc điều trị ngoại trú'], ['chi_tiet.chan_doan_chinh', 'Chẩn đoán chính đã ghi nhận (mạn)'], ['chi_tiet.nhap_vien', 'Nhập viện đã ghi nhận (cấp)']]}>
      {(record, reload) => <>
      <details><summary>Nội dung bệnh án đã lưu</summary><FieldDetails record={record} fields={Object.entries(editorFields.hosobenhan).map(([field, definition]) => [field, definition.label, { type: definition.type }])} />
        <FieldDetails record={record.chi_tiet} fields={Object.entries(editorFields[record.loai_benh_an === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman']).map(([field, definition]) => [field, definition.label, { type: definition.type }])} />
      </details>
      <RecordWorkflow record={record} onChanged={(status, options) => {
        setNotice(status === 'completed' ? 'Đã hoàn tất hồ sơ.' : status === 'in_progress' ? 'Đã bắt đầu khám.' : '')
        return reload(options)
      }} />
      <RecordCancelAction record={record} onCancelled={() => {
        setNotice('Đã hủy hồ sơ.')
        return reload()
      }} />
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
      <LabResults recordPath={path} />
      <MediaPanel key={id} recordPath={path} writable={can('media.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} recovery={recovery.forKey('record:media')} onAttachmentsChanged={() => setAttachmentRevision((value) => value + 1)} />
      {record.loai_benh_an === 'MAN' && <>
        <UasRecordSummary recordPath={path} />
        <LesionHistory recordPath={path} writable={can('lesions.write') && record.assigned_to_current_doctor && ['draft', 'in_progress'].includes(record.trang_thai)} attachmentRevision={attachmentRevision} recovery={recovery} />
      </>}
      </>}
    </DetailView>
  </section>
}
