import { useState } from 'react'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { AppIcon } from '../../shared/ui/icons.jsx'
import { formatEnumDisplay, formatTreatmentStepLabel } from '../../shared/ui/clinical-labels.js'
import { useSession } from '../auth/context.js'
import { canAccessAnalytics } from '../auth/session.js'

const DONUT_COLORS = ['var(--dm-primary)', 'var(--dm-cap-fg)', 'var(--dm-info-fg)', 'var(--dm-man-fg)', 'var(--dm-text-muted)']

function SvgDonutChart({ title, segments = [] }) {
  const positive = segments.filter((s) => Number(s.value) > 0)
  const total = positive.reduce((acc, s) => acc + Number(s.value), 0)
  const radius = 44
  const circumference = 2 * Math.PI * radius
  const arcs =
    total > 0
      ? positive.reduce((acc, seg, idx) => {
          const prev = acc.length > 0 ? acc[acc.length - 1].end : 0
          const fraction = Number(seg.value) / total
          acc.push({
            seg,
            idx,
            dashLen: fraction * circumference,
            offset: -prev * circumference,
            end: prev + fraction,
          })
          return acc
        }, [])
      : []

  return (
    <div style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--dm-border)', background: 'var(--dm-surface-subtle)' }}>
      <strong style={{ display: 'block', fontSize: '0.84rem', marginBottom: '0.55rem' }}>{title}</strong>
      {total === 0 ? (
        <p style={{ fontSize: '0.8rem', color: 'var(--dm-text-muted)', margin: 0 }}>Chưa có dữ liệu trong tập hồ sơ hiện tại.</p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
          <svg width="118" height="118" viewBox="0 0 118 118" role="img" aria-label={title}>
            <circle cx="59" cy="59" r={radius} fill="none" stroke="var(--dm-border)" strokeWidth="16" />
            {arcs.map(({ seg, idx, dashLen, offset }) => (
              <circle
                key={seg.label}
                cx="59"
                cy="59"
                r={radius}
                fill="none"
                stroke={seg.color || DONUT_COLORS[idx % DONUT_COLORS.length]}
                strokeWidth="16"
                strokeDasharray={`${dashLen.toFixed(2)} ${(circumference - dashLen).toFixed(2)}`}
                strokeDashoffset={offset.toFixed(2)}
                transform="rotate(-90 59 59)"
              />
            ))}
            <text x="59" y="57" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--dm-text)">
              {total}
            </text>
            <text x="59" y="72" textAnchor="middle" fontSize="9.5" fill="var(--dm-text-muted)">
              hồ sơ
            </text>
          </svg>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.3rem', fontSize: '0.8rem' }}>
            {segments.map((seg, idx) => {
              const val = Number(seg.value || 0)
              const pct = total > 0 ? Math.round((val / total) * 100) : 0
              return (
                <li key={seg.label} className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '3px',
                      background: seg.color || DONUT_COLORS[idx % DONUT_COLORS.length],
                      display: 'inline-block',
                    }}
                  />
                  <span>{seg.label}:</span>
                  <strong>{val}</strong>
                  <span style={{ color: 'var(--dm-text-muted)' }}>({pct}%)</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

function SvgHorizontalBars({ title, subtitle = '', rows = [] }) {
  const maxVal = Math.max(1, ...rows.map((r) => Number(r.value || 0)))
  return (
    <div style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--dm-border)', background: 'var(--dm-surface-subtle)' }}>
      <strong style={{ display: 'block', fontSize: '0.84rem' }}>{title}</strong>
      {subtitle && <small style={{ display: 'block', fontSize: '0.74rem', color: 'var(--dm-text-muted)', marginBottom: '0.5rem' }}>{subtitle}</small>}
      {rows.length === 0 ? (
        <p style={{ fontSize: '0.8rem', color: 'var(--dm-text-muted)', margin: '0.35rem 0 0' }}>Chưa có bản ghi đánh giá.</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.5rem' }}>
          {rows.map((row) => {
            const val = Number(row.value || 0)
            const widthPct = Math.max(2, Math.round((val / maxVal) * 100))
            return (
              <div key={row.label} className="tabular-nums" style={{ fontSize: '0.79rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.15rem' }}>
                  <span>{row.label}</span>
                  <strong>{val}</strong>
                </div>
                <svg width="100%" height="10" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true">
                  <rect x="0" y="0" width="200" height="10" rx="5" fill="var(--dm-border)" />
                  {val > 0 && (
                    <rect x="0" y="0" width={Math.round((widthPct / 100) * 200)} height="10" rx="5" fill={row.color || 'var(--dm-primary)'} />
                  )}
                </svg>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function AnalyticsPage({ initialData = null }) {
  const { session } = useSession()
  const [refreshRev, setRefreshRev] = useState(0)
  const user = session?.user
  const canAnalytics = Boolean(initialData || canAccessAnalytics(user))
  const overview = useResource('/analytics/overview', {
    enabled: !initialData && canAnalytics,
    refreshKey: refreshRev,
  })
  if (!canAnalytics) {
    return (
      <section>
        <h1>Phân tích Lâm sàng &amp; Điều hành Chuyên khoa</h1>
        <p role="alert">Bạn không có quyền xem báo cáo phân tích và thống kê.</p>
      </section>
    )
  }

  const rawData = initialData || overview.data
  const validOverview = Boolean(
    rawData
    && typeof rawData === 'object'
    && !Array.isArray(rawData)
    && ('clinical_cohort' in rawData || 'branch_operations' in rawData),
  )
  const cohort = validOverview ? rawData.clinical_cohort : null
  const ops = validOverview ? rawData.branch_operations : null

  const typeSegments = cohort
    ? [
        { label: 'Mày đay mạn (MAN)', value: cohort.records_by_type?.MAN || 0, color: 'var(--dm-man-fg)' },
        { label: 'Mề đay cấp (CAP)', value: cohort.records_by_type?.CAP || 0, color: 'var(--dm-cap-fg)' },
        { label: 'Tùy chỉnh (TUY_CHINH)', value: cohort.records_by_type?.TUY_CHINH || 0, color: 'var(--dm-primary)' },
      ]
    : []

  const subtypeSegments = cohort?.chronic_subtypes?.by_main_diagnosis
    ? Object.entries(cohort.chronic_subtypes.by_main_diagnosis).map(([code, count], idx) => ({
        label: formatEnumDisplay('chan_doan_chinh', code),
        value: count,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      }))
    : []

  const uasBands = cohort?.disease_control?.uas7_bands
  const uasRows = uasBands
    ? [
        { label: '0 điểm (Không triệu chứng)', value: uasBands.band_0, color: 'var(--dm-teal-900)' },
        { label: '1–6 điểm (Kiểm soát tốt)', value: uasBands.band_1_6, color: 'var(--dm-primary)' },
        { label: '7–15 điểm (Hoạt động nhẹ)', value: uasBands.band_7_15, color: 'var(--dm-warn-fg)' },
        { label: '16–27 điểm (Hoạt động trung bình)', value: uasBands.band_16_27, color: 'var(--dm-cap-fg)' },
        { label: '28–42 điểm (Hoạt động nặng)', value: uasBands.band_28_42, color: 'var(--dm-danger)' },
      ]
    : []

  const EAACI_STEPS = ['KHONG_THUOC', 'BAC_1_H1_CHUAN', 'BAC_2_H1_TANG_LIEU', 'BAC_3_OMALIZUMAB', 'BAC_4_CYCLOSPORINE']
  const ladderMap = new Map(
    (Array.isArray(cohort?.treatment_ladder) ? cohort.treatment_ladder : []).map((item) => [
      String(item.step_code || ''),
      Number(item.item_count || 0),
    ]),
  )
  const ladderRows = cohort?.treatment_ladder
    ? [
        ...EAACI_STEPS.map((code) => ({
          label: formatTreatmentStepLabel(code),
          value: ladderMap.get(code) || 0,
          color: 'var(--dm-primary)',
        })),
        ...[...ladderMap.entries()]
          .filter(([code]) => code && !EAACI_STEPS.includes(code))
          .map(([code, count]) => ({
            label: formatTreatmentStepLabel(code),
            value: count,
            color: 'var(--dm-info-fg)',
          })),
      ]
    : []

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <header className="emr-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Phân tích Lâm sàng &amp; Điều hành Chuyên khoa</h1>
        </div>
        <div className="emr-screen-only" style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="secondary" onClick={() => setRefreshRev((v) => v + 1)}>
            Làm mới số liệu
          </button>
          <button type="button" className="secondary" onClick={() => window.print()}>
            <AppIcon name="printer" size={16} />
            <span>In báo cáo A4</span>
          </button>
        </div>
      </header>

      {!initialData && <ResourceState loading={overview.loading} error={overview.error} retry={overview.retry} />}

      {!overview.loading && !overview.error && !validOverview && (
        <section className="emr-card">
          <p style={{ margin: 0 }}>Chưa có dữ liệu thống kê khả dụng tại thời điểm hiện tại.</p>
        </section>
      )}

      {cohort && (
        <section className="emr-card" aria-label="Thống kê quần thể lâm sàng bác sĩ phụ trách">
          <div className="emr-card__head">
            <div>
              <h2 className="emr-card__title">I. Quần thể Bệnh án Lâm sàng Phụ trách</h2>
            </div>
          </div>

          <div className="emr-grid-4" style={{ marginBottom: '0.9rem' }}>
            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Tổng hồ sơ phụ trách</small>
              <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700 }}>{cohort.total_assigned_records || 0}</div>
              <small className="tabular-nums">
                Đang khám: {cohort.records_by_status?.in_progress || 0} · Hoàn tất: {cohort.records_by_status?.completed || 0}
              </small>
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Kiểm soát bệnh UCT ≥ 12</small>
              <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--dm-ok-fg)' }}>
                {cohort.disease_control?.uct_control?.controlled_gte_12 || 0} / {cohort.disease_control?.uct_control?.total_assessed || 0}
              </div>
              <small className="tabular-nums">Chưa kiểm soát (&lt; 12): {cohort.disease_control?.uct_control?.uncontrolled_lt_12 || 0}</small>
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Tuân thủ nhật ký UAS7 (7 ngày)</small>
              <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700 }}>
                {cohort.diary_adherence
                  ? `${cohort.diary_adherence.full_7_day_cycles}/${cohort.diary_adherence.total_cycles}`
                  : '—'}
              </div>
              <small className="tabular-nums">
                {cohort.diary_adherence?.avg_valid_days != null
                  ? `TB ${cohort.diary_adherence.avg_valid_days} / 7 ngày hợp lệ`
                  : 'Chưa có chu kỳ hoàn tất'}
              </small>
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Cảnh báo sàng lọc phản vệ</small>
              <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, color: cohort.red_flag_alerts_count > 0 ? 'var(--dm-danger)' : 'inherit' }}>
                {cohort.red_flag_alerts_count || 0}
              </div>
              <small>Bệnh nhân từng khai cờ đỏ</small>
            </div>
          </div>

          <div className="emr-grid-2" style={{ marginBottom: '0.85rem' }}>
            <SvgDonutChart title="Phân bố Loại Bệnh án Hiệu lực" segments={typeSegments} />
            <SvgDonutChart title="Phân bố Thể bệnh Mày đay Mạn tính" segments={subtypeSegments} />
          </div>

          {cohort.chronic_subtypes?.by_csu_subgroup && Object.keys(cohort.chronic_subtypes.by_csu_subgroup).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem', marginBottom: '0.85rem', fontSize: '0.81rem' }}>
              <strong>Endotype nội sinh CSU:</strong>
              {Object.entries(cohort.chronic_subtypes.by_csu_subgroup).map(([subKey, cnt]) => (
                <span key={subKey} className="emr-metric-pill emr-metric-pill--info tabular-nums">
                  {subKey}: {cnt} ca
                </span>
              ))}
            </div>
          )}

          <div className="emr-grid-2">
            {uasBands ? (
              <SvgHorizontalBars
                title="Phân bố Dải Điểm Hoạt động Bệnh UAS7 (/42)"
                subtitle={(uasBands.note || '').replace(/\s*\(P\d+\)/g, '') || 'Dải điểm tham chiếu mô tả từ đánh giá bác sĩ'}
                rows={uasRows}
              />
            ) : (
              <div style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
                <strong>Phân bố UAS7</strong>
                <p style={{ fontSize: '0.8rem', color: 'var(--dm-text-muted)' }}>Tài khoản hiện tại không có quyền đọc UAS7.</p>
              </div>
            )}

            {cohort.treatment_ladder !== null ? (
              <SvgHorizontalBars
                title="Bậc thang Phác đồ Điều trị EAACI/GA²LEN"
                subtitle="Số lượt chỉ định thuốc theo bậc phác đồ trên đơn đang hiệu lực"
                rows={ladderRows}
              />
            ) : (
              <div style={{ padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
                <strong>Bậc thang Phác đồ EAACI</strong>
                <p style={{ fontSize: '0.8rem', color: 'var(--dm-text-muted)' }}>Tài khoản hiện tại không có quyền đọc đơn thuốc.</p>
              </div>
            )}
          </div>
        </section>
      )}

      {ops && (
        <section className="emr-card" aria-label="Thống kê vận hành cấp cơ sở y tế">
          <div className="emr-card__head">
            <div>
              <h2 className="emr-card__title">
                II. Điều hành Cơ sở &amp; Khoa/Phòng · {ops.branch_summary?.branch_name || `Chi nhánh #${ops.branch_summary?.branch_id}`}
              </h2>
            </div>
          </div>

          <div className="emr-grid-4" style={{ marginBottom: '0.9rem' }}>
            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Quy mô Khoa / Phòng khám</small>
              <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                {ops.branch_summary?.total_departments || 0} khoa · {ops.branch_summary?.total_rooms || 0} phòng
              </div>
              <small className="tabular-nums">
                Nhân sự hoạt động: {ops.branch_summary?.active_staff_count || 0}
                {Number(ops.branch_summary?.unassigned_rooms_count || 0) > 0
                  ? ` · ${ops.branch_summary.unassigned_rooms_count} phòng chưa gắn khoa`
                  : ''}
              </small>
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Hồ sơ hiệu lực toàn cơ sở</small>
              <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                {ops.branch_summary?.active_records_count || 0}
              </div>
              {ops.branch_summary?.pending_queue_count != null && (
                <small className="tabular-nums">Hàng đợi chờ nhận (toàn hệ thống): {ops.branch_summary.pending_queue_count} ca</small>
              )}
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Chỉ định Cận lâm sàng</small>
              <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                {ops.lab_turnaround?.avg_turnaround_hours != null ? `${ops.lab_turnaround.avg_turnaround_hours} giờ` : '—'}
              </div>
              {ops.lab_turnaround == null ? (
                <small style={{ color: 'var(--dm-text-muted)' }}>Không có quyền đọc CLS</small>
              ) : (
                <small className="tabular-nums">
                  Chờ KQ: {ops.lab_turnaround.waiting_requests || 0} · KHẨN: {ops.lab_turnaround.urgent_open_requests || 0}
                </small>
              )}
            </div>

            <div style={{ padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)' }}>
              <small style={{ color: 'var(--dm-text-muted)' }}>Độ khớp phân loại sơ bộ</small>
              <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--dm-primary)' }}>
                {ops.classification_concordance?.concordance_rate_pct != null
                  ? `${ops.classification_concordance.concordance_rate_pct}%`
                  : '—'}
              </div>
              <small className="tabular-nums">
                Khớp {ops.classification_concordance?.matched_count || 0}/{ops.classification_concordance?.total_confirmed || 0} phiếu đã chốt
              </small>
            </div>
          </div>

          {Array.isArray(ops.departments_workload) && ops.departments_workload.length > 0 && (
            <div className="table-scroll">
              <table className="emr-matrix-table tabular-nums">
                <thead>
                  <tr>
                    <th>Khoa / Đơn vị</th>
                    <th>Loại khoa</th>
                    <th>Số phòng khám</th>
                    <th>Nhân sự</th>
                    <th>Tổng phiên khám thực hiện</th>
                  </tr>
                </thead>
                <tbody>
                  {ops.departments_workload.map((dept) => (
                    <tr key={dept.department_id}>
                      <td><strong>{dept.department_name}</strong></td>
                      <td>{dept.department_type}</td>
                      <td>{dept.room_count}</td>
                      <td>{dept.staff_count}</td>
                      <td><strong>{dept.visit_count}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
