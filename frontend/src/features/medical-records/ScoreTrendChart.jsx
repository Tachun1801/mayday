import { ResourceState } from '../../shared/ui/DataView.jsx'
import { useResource } from '../../shared/use-resource.js'
import { buildPolylinePoints, normalizeAasSeries, normalizeUasSeries } from './score-chart.js'

const WIDTH = 520
const HEIGHT = 180
const PAD_X = 36
const PAD_Y = 20

export function ScoreSvgChart({ title, dates, series, maxY }) {
  if (!Array.isArray(dates) || !dates.length || !Number.isFinite(maxY) || maxY <= 0) {
    const label = title ? `${title.charAt(0).toLowerCase()}${title.slice(1)}` : 'biểu đồ'
    return <p>Chưa có dữ liệu điểm hợp lệ để vẽ {label}.</p>
  }
  const plotW = WIDTH - PAD_X * 2
  const plotH = HEIGHT - PAD_Y * 2
  const ticks = [0, Math.round(maxY / 2), maxY]
  const firstDate = dates[0]
  const lastDate = dates[dates.length - 1]
  return <figure className="score-chart">
    <figcaption><strong>{title}</strong> ({dates.length} ngày · {firstDate === lastDate ? firstDate : `${firstDate} → ${lastDate}`})</figcaption>
    <svg role="img" aria-label={title} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" style={{ maxWidth: `${WIDTH}px`, height: 'auto', display: 'block' }}>
      <title>{title}</title>
      {ticks.map((tick) => {
        const y = PAD_Y + plotH - (tick / maxY) * plotH
        return <g key={tick}>
          <line x1={PAD_X} y1={y} x2={WIDTH - PAD_X} y2={y} stroke="var(--dm-border-strong)" strokeDasharray="3 3" />
          <text x={PAD_X - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--dm-text-muted)">{tick}</text>
        </g>
      })}
      {series.map((line) => {
        const pts = buildPolylinePoints(line.values, { width: WIDTH, height: HEIGHT, padX: PAD_X, padY: PAD_Y, maxY })
        return <g key={line.key}>
          {line.values.length > 1 && <polyline fill="none" stroke={line.color} strokeWidth={line.width || 2} points={pts} />}
          {line.values.map((val, idx) => {
            const x = line.values.length === 1 ? PAD_X + plotW / 2 : PAD_X + (idx / (line.values.length - 1)) * plotW
            const y = PAD_Y + plotH - (Math.max(0, Math.min(maxY, val)) / maxY) * plotH
            return <circle key={`${line.key}-${dates[idx]}-${idx}`} cx={x} cy={y} r={3.5} fill={line.color}>
              <title>{`${dates[idx]} · ${line.label}: ${val}`}</title>
            </circle>
          })}
        </g>
      })}
      <text x={PAD_X} y={HEIGHT - 4} fontSize="10" fill="var(--dm-text-muted)">{firstDate}</text>
      {lastDate !== firstDate && <text x={WIDTH - PAD_X} y={HEIGHT - 4} textAnchor="end" fontSize="10" fill="var(--dm-text-muted)">{lastDate}</text>}
    </svg>
    <p><small>
      {series.map((line, index) => (
        <span key={line.key} style={{ marginRight: index < series.length - 1 ? '10px' : 0 }}>
          <span aria-hidden="true" style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', backgroundColor: line.color, marginRight: '4px', verticalAlign: 'middle' }} />
          {line.label}
        </span>
      ))}
      {' '}(dữ liệu đã lưu từ máy chủ, không tự suy diễn lâm sàng)
    </small></p>
  </figure>
}

export function UasTrendChart({ path, refreshKey = 0 }) {
  const sep = path.includes('?') ? '&' : '?'
  const state = useResource(`${path}${sep}page=1&limit=30`, { refreshKey })
  if (state.loading || state.error) return <ResourceState {...state} />
  const points = normalizeUasSeries(state.data?.items)
  return <ScoreSvgChart
    title="Biểu đồ xu hướng UAS ngày (0–6)"
    dates={points.map((p) => p.date)}
    maxY={6}
    series={[
      { key: 'uas', label: 'UAS ngày (tổng)', color: 'var(--dm-chart-uas)', width: 2.5, values: points.map((p) => p.uas) },
      { key: 'hss', label: 'HSS · Sẩn phù', color: 'var(--dm-chart-hss)', width: 1.5, values: points.map((p) => p.hss) },
      { key: 'iss', label: 'ISS · Ngứa', color: 'var(--dm-chart-iss)', width: 1.5, values: points.map((p) => p.iss) },
    ]}
  />
}

export function AasTrendChart({ path, refreshKey = 0 }) {
  const sep = path.includes('?') ? '&' : '?'
  const state = useResource(`${path}${sep}page=1&limit=30`, { refreshKey })
  if (state.loading || state.error) return <ResourceState {...state} />
  const points = normalizeAasSeries(state.data?.items)
  return <ScoreSvgChart
    title="Biểu đồ xu hướng phù mạch AAS ngày (0–12)"
    dates={points.map((p) => p.date)}
    maxY={12}
    series={[
      { key: 'aas', label: 'Điểm AAS ngày', color: 'var(--dm-chart-aas)', width: 2.5, values: points.map((p) => p.score) },
    ]}
  />
}
