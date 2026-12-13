import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { DetailView, FieldDetails, RemoteTable } from '../../shared/ui/DataView.jsx'
import { DeferredDetails } from '../../shared/ui/DeferredDetails.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { acuteVisitFields, chronicVisitFields, recordSections, visitFields } from './clinical-fields.js'
import { ContentEditor, HistoryEditor } from './ClinicalEditor.jsx'
import { LabEntry, ObservationEntry, PrescriptionEntry } from './VisitEntry.jsx'
import { LabResults, Prescriptions } from './ClinicalResults.jsx'
import { PromsEntryForm, ProvocationTestEntryForm } from './ChronicScalesForms.jsx'
import { ChronicScalesSummary } from './UasSummary.jsx'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'

export function VisitDetails({ visit }) {
  const fields = visit.loai_benh_an === 'CAP' ? acuteVisitFields : visit.loai_benh_an === 'MAN' ? chronicVisitFields : []
  return <>
    <FieldDetails record={visit} fields={visitFields} />
    {fields.length === 0 ? <p role="alert">Loại phiên khám chưa được hỗ trợ.</p>
      : !visit.chi_tiet ? <p>Chưa có nội dung chi tiết của phiên khám.</p>
        : <FieldDetails record={visit.chi_tiet} fields={fields} />}
  </>
}
export function VisitPage() {
  const { id, visitId } = useParams()
  const { session } = useSession()
  const [rxRevision, setRxRevision] = useState(0)
  const [labRevision, setLabRevision] = useState(0)
  const [chronicRevision, setChronicRevision] = useState(0)
  const recordPath = `/medical-records/${encodeURIComponent(id)}`
  const path = `${recordPath}/visits/${encodeURIComponent(visitId)}`
  const recovery = useMutationRecovery(path)
  const rxLatch = recovery.forKey('visit:prescription')
  const labLatch = recovery.forKey('visit:lab')
  const contentLatch = recovery.forKey('visit:content')
  const promsLatch = recovery.forKey('visit:proms')
  const provocationLatch = recovery.forKey('visit:provocation')
  return <section><Link to={recordPath}>← Hồ sơ bệnh án</Link><h1>Chi tiết phiên khám</h1>
    <DetailView key={id} path={recordPath} fields={[]}>
      {(record) => <DetailView key={`${id}/${visitId}`} path={path} fields={[]}>
        {(visit, reload) => <>
          <VisitDetails visit={visit} />
          {hasAllowedAction(session?.user, 'records.write') && record.assigned_to_current_doctor && String(visit.ma_bac_si) === String(session?.user.staff_id) && ['draft', 'in_progress'].includes(record.trang_thai) && <>
            <ContentEditor title="Nhập và sửa nội dung khám" path={path} reload={reload} recovery={contentLatch} expectedIdField="ma_phien_kham" expectedId={visit.ma_phien_kham} groups={[
              { key: 'visit', table: 'phienkham', label: 'Thông tin phiên khám', initial: visit },
              { key: 'detail', table: visit.loai_benh_an === 'CAP' ? 'phienkhamcap' : 'phienkhamman', label: 'Nội dung khám cấp/mạn', initial: visit.chi_tiet },
            ]} />
            <ObservationEntry path={path} recordPath={recordPath} type={visit.loai_benh_an} reload={reload} recovery={recovery} />
            <PrescriptionEntry path={path} recordPath={recordPath} reload={() => setRxRevision((value) => value + 1)} recovery={rxLatch} />
            <LabEntry path={path} recordPath={recordPath} type={visit.loai_benh_an} reload={() => setLabRevision((value) => value + 1)} recovery={labLatch} />
            {visit.loai_benh_an === 'MAN' && <>
              <PromsEntryForm path={path} recordPath={recordPath} reload={() => setChronicRevision((value) => value + 1)} recovery={promsLatch} />
              <ProvocationTestEntryForm path={path} recordPath={recordPath} reload={() => setChronicRevision((value) => value + 1)} recovery={provocationLatch} />
            </>}
          </>}
          {record.trang_thai === 'completed' && <p role="status">Hồ sơ đã hoàn tất. Nội dung chỉ được xem.</p>}
          {record.trang_thai === 'cancelled' && <p role="status">Hồ sơ đã hủy. Nội dung chỉ được xem.</p>}
          <Prescriptions
            recordPath={recordPath}
            refreshKey={rxRevision}
            canCancel={Boolean(hasAllowedAction(session?.user, 'records.write') && record.assigned_to_current_doctor && String(visit.ma_bac_si) === String(session?.user.staff_id) && ['draft', 'in_progress'].includes(record.trang_thai))}
            recovery={recovery}
          /><LabResults recordPath={recordPath} refreshKey={labRevision} />
          {visit.loai_benh_an === 'MAN' && <ChronicScalesSummary recordPath={recordPath} refreshKey={chronicRevision} />}
        </>}
      </DetailView>}
    </DetailView>
  </section>
}
function ClinicalHistorySection({ recordPath, section, writable }) {
  const [revision, setRevision] = useState(0)
  const sectionPath = `${recordPath}/clinical/${section.path}`
  return <DeferredDetails summary={section.title}>
    <RemoteTable path={sectionPath} refreshKey={revision} title={section.title} idField={section.id}
      columns={[[section.id, 'Mã bản ghi'], ...section.fields.slice(0, 2)]}
      renderDetails={(item) => <FieldDetails record={item} fields={section.fields} />} />
    {writable && ['personal-history', 'previous-episodes', 'allergy-context', 'infections'].includes(section.path) &&
      <HistoryEditor path={sectionPath} section={section} onSaved={() => setRevision((value) => value + 1)} />}
  </DeferredDetails>
}
export function ClinicalHistory({ recordPath, type, writable = false }) {
  return <section aria-label="Dữ liệu lâm sàng đã ghi nhận"><h2>Tiền sử và thông tin khám đã lưu</h2>
    {recordSections.filter((section) => !section.type || section.type === type).map((section) =>
      <ClinicalHistorySection key={section.path} recordPath={recordPath} section={section} writable={writable} />)}
  </section>
}
