import { PrescriptionEntry } from '../medical-records/VisitEntry.jsx'
import { LabResults, Prescriptions } from '../medical-records/ClinicalResults.jsx'
import { LabRequestsPanel } from '../medical-records/LabRequestsPanel.jsx'
import { formatTreatmentStepLabel } from '../../shared/ui/clinical-labels.js'
import { EmrLongitudinalChart } from './EmrLongitudinalChart.jsx'

function renderUasDelta(delta) {
  if (delta === null || delta === undefined) return null
  if (delta < 0) {
    return <span className="emr-metric-pill emr-metric-pill--ok">↓ {Math.abs(delta)} (Cải thiện)</span>
  }
  if (delta > 0) {
    return <span className="emr-metric-pill emr-metric-pill--danger">↑ +{delta} (Tăng nặng)</span>
  }
  return <span className="emr-metric-pill">0 (Ổn định)</span>
}

function renderUctDelta(delta) {
  if (delta === null || delta === undefined) return null
  if (delta > 0) {
    return <span className="emr-metric-pill emr-metric-pill--ok">↑ +{delta} (Kiểm soát tốt hơn)</span>
  }
  if (delta < 0) {
    return <span className="emr-metric-pill emr-metric-pill--danger">↓ {delta} (Giảm kiểm soát)</span>
  }
  return <span className="emr-metric-pill">0 (Ổn định)</span>
}

export function EmrFollowUpTab({
  draft,
  snapshot = null,
  canEditVisit = false,
  workspaceRevision = 0,
  onReloadWorkspace,
}) {
  const recordId = draft?.record?.id
  const visitId = draft?.visitId
  const recordPath = `/medical-records/${encodeURIComponent(recordId)}`
  const visitPath = visitId ? `${recordPath}/visits/${encodeURIComponent(visitId)}` : ''
  const timeline = Array.isArray(snapshot?.timeline) ? snapshot.timeline : []

  return (
    <div style={{ display: 'grid', gap: '0.85rem' }}>
      <section className="emr-card">
        <div className="emr-card__head">
          <div>
            <h2 className="emr-card__title">I. Diễn tiến qua các lần khám</h2>
          </div>
        </div>

        {timeline.length === 0 ? (
          <p>Hồ sơ hiện chưa có chuỗi phiên khám để đối chiếu diễn tiến.</p>
        ) : (
          <>
            <EmrLongitudinalChart timeline={timeline} />
            <div className="table-scroll">
            <table className="emr-matrix-table tabular-nums">
              <thead>
                <tr>
                  <th>Lần khám</th>
                  <th>Ngày khám</th>
                  <th>UAS7 (/42) &amp; Biến thiên</th>
                  <th>UCT (/16) &amp; Biến thiên</th>
                  <th>Phác đồ / Đơn thuốc</th>
                  <th>Hẹn tái khám</th>
                </tr>
              </thead>
              <tbody>
                {timeline.map((row) => {
                  const uasVal = row.uas7_primary ?? row.uas7_score
                  const uctVal = row.uct_diem ?? row.uct_score
                  return (
                    <tr key={row.visit_id}>
                      <td><strong>Lần {row.lan_kham_thu}</strong> (#{row.visit_id})</td>
                      <td>{row.ngay_kham}</td>
                      <td>
                        {uasVal != null ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }}>
                            <strong>{uasVal}/42</strong>
                            {renderUasDelta(row.uas7_delta)}
                          </div>
                        ) : '—'}
                      </td>
                      <td>
                        {uctVal != null ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }}>
                            <strong>{uctVal}/16</strong>
                            {renderUctDelta(row.uct_delta)}
                          </div>
                        ) : '—'}
                      </td>
                      <td>
                        <div>
                          {row.treatment_summary
                            || (row.prescription_count != null ? `${row.prescription_count} đơn` : '—')}
                        </div>
                        {Array.isArray(row.treatment_steps) && row.treatment_steps.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginTop: '0.25rem' }}>
                            {row.treatment_steps.map((stepCode) => (
                              <span key={stepCode} className="emr-metric-pill emr-metric-pill--info" style={{ fontSize: '0.7rem' }}>
                                {formatTreatmentStepLabel(stepCode)}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>{row.ngay_hen_tai_kham || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <section className="emr-card">
        <div className="emr-card__head">
          <div>
            <h2 className="emr-card__title">II. Kê đơn thuốc &amp; Chỉ dẫn ngừng thuốc trước xét nghiệm</h2>
          </div>
        </div>
        {canEditVisit && visitPath && (
          <PrescriptionEntry path={visitPath} reload={onReloadWorkspace} />
        )}
        {snapshot?.prescriptions !== null && (
          <Prescriptions recordPath={recordPath} refreshKey={workspaceRevision} canCancel={canEditVisit} onCancelled={onReloadWorkspace} />
        )}
      </section>

      <section className="emr-card">
        <div className="emr-card__head">
          <div>
            <h2 className="emr-card__title">III. Chỉ định &amp; Lịch sử Cận lâm sàng</h2>
          </div>
        </div>
        <LabRequestsPanel recordId={recordId} visitId={visitId} recordType={draft?.record?.type} writable={canEditVisit} onChanged={onReloadWorkspace} />
        {snapshot?.labs !== null && (
          <LabResults recordPath={recordPath} refreshKey={workspaceRevision} />
        )}
      </section>
    </div>
  )
}
