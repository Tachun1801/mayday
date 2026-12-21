export function EmrLongitudinalChart({ timeline = [] }) {
  const rows = Array.isArray(timeline) ? timeline : []
  const points = rows.map((row, index) => {
    const uasRaw = row.uas7_primary ?? row.uas7_score
    const uctRaw = row.uct_diem ?? row.uct_score
    const uas = uasRaw != null && Number.isFinite(Number(uasRaw)) ? Number(uasRaw) : null
    const uct = uctRaw != null && Number.isFinite(Number(uctRaw)) ? Number(uctRaw) : null
    return {
      index,
      label: `Lần ${row.lan_kham_thu ?? index + 1}`,
      date: row.ngay_kham || '',
      uas,
      uct,
    }
  })

  const hasAnyMetric = points.some((p) => p.uas !== null || p.uct !== null)
  if (!hasAnyMetric) return null

  const width = 560
  const height = 185
  const padLeft = 42
  const padRight = 38
  const padTop = 20
  const padBottom = 36
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom

  const xFor = (i) => (points.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (points.length - 1)) * plotW)
  const yForUas = (val) => padTop + plotH - (Math.max(0, Math.min(42, val)) / 42) * plotH
  const yForUct = (val) => padTop + plotH - (Math.max(0, Math.min(16, val)) / 16) * plotH

  const uasPoints = points.filter((p) => p.uas !== null)
  const uctPoints = points.filter((p) => p.uct !== null)
  const uasPolyline = uasPoints.map((p) => `${xFor(p.index).toFixed(1)},${yForUas(p.uas).toFixed(1)}`).join(' ')
  const uctPolyline = uctPoints.map((p) => `${xFor(p.index).toFixed(1)},${yForUct(p.uct).toFixed(1)}`).join(' ')
  const uctControlY = yForUct(12)

  return (
    <div style={{ marginBottom: '0.85rem', padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dm-border)', background: 'var(--dm-surface-subtle)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.4rem', fontSize: '0.79rem' }}>
        <strong>Biểu đồ xu hướng đa thang điểm: UAS7 (/42 · giảm là tốt) &amp; UCT (/16 · ≥12 kiểm soát tốt)</strong>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <span style={{ color: 'var(--dm-chart-uas)', fontWeight: 600 }}>● UAS7 (0–42)</span>
          <span style={{ color: 'var(--dm-chart-uct)', fontWeight: 600 }}>■ UCT (0–16)</span>
        </div>
      </div>
      <svg
        role="img"
        aria-label="Biểu đồ diễn tiến UAS7 và UCT qua các lần khám"
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', maxHeight: '195px', display: 'block' }}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + plotH * (1 - ratio)
          return (
            <g key={ratio}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="var(--dm-border-strong)" strokeWidth="1" />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--dm-chart-uas)">
                {Math.round(ratio * 42)}
              </text>
              <text x={width - padRight + 6} y={y + 4} textAnchor="start" fontSize="10" fill="var(--dm-chart-uct)">
                {Math.round(ratio * 16)}
              </text>
            </g>
          )
        })}

        <line
          x1={padLeft}
          y1={uctControlY}
          x2={width - padRight}
          y2={uctControlY}
          stroke="var(--dm-chart-uct)"
          strokeDasharray="4 4"
          strokeWidth="1"
        />

        {uasPoints.length >= 2 && (
          <polyline fill="none" stroke="var(--dm-chart-uas)" strokeWidth="2.4" points={uasPolyline} />
        )}
        {uctPoints.length >= 2 && (
          <polyline fill="none" stroke="var(--dm-chart-uct)" strokeWidth="2.4" points={uctPolyline} />
        )}

        {uasPoints.map((p) => (
          <g key={`uas-${p.index}`}>
            <circle cx={xFor(p.index)} cy={yForUas(p.uas)} r="4" fill="var(--dm-chart-uas)" />
            <text x={xFor(p.index)} y={yForUas(p.uas) - 7} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--dm-chart-uas)">
              {p.uas}
            </text>
          </g>
        ))}
        {uctPoints.map((p) => (
          <g key={`uct-${p.index}`}>
            <rect x={xFor(p.index) - 3.5} y={yForUct(p.uct) - 3.5} width="7" height="7" fill="var(--dm-chart-uct)" />
            <text x={xFor(p.index)} y={yForUct(p.uct) + 13} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--dm-chart-uct)">
              {p.uct}
            </text>
          </g>
        ))}

        {points.map((p) => (
          <text
            key={`lbl-${p.index}`}
            x={xFor(p.index)}
            y={height - 10}
            textAnchor="middle"
            fontSize="10.5"
            fill="var(--dm-text-secondary)"
          >
            {p.label}
          </text>
        ))}
      </svg>
    </div>
  )
}
