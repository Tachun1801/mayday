import { formatBytes, formatEnumDisplay } from './clinical-labels.js'

export { formatBytes, formatEnumDisplay }

const INTERVAL_UNITS = [
  ['years', 'năm'],
  ['months', 'tháng'],
  ['days', 'ngày'],
  ['hours', 'giờ'],
  ['minutes', 'phút'],
  ['seconds', 'giây'],
  ['milliseconds', 'ms'],
]
const INTERVAL_KEYS = new Set(INTERVAL_UNITS.map(([key]) => key))

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function formatInterval(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'string') return value.trim() || '—'
  if (!isPlainObject(value)) return '—'
  const keys = Object.keys(value)
  if (keys.some((key) => !INTERVAL_KEYS.has(key) || !Number.isFinite(value[key]) || value[key] < 0)) {
    return '—'
  }
  const parts = []
  for (const [key, unit] of INTERVAL_UNITS) {
    const amount = value[key] ?? 0
    if (amount !== 0) parts.push(`${amount} ${unit}`)
  }
  return parts.length ? parts.join(' ') : '0 giây'
}

export function showValue(value, meta) {
  if (meta?.type === 'interval') return formatInterval(value)
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  if (typeof value === 'object') return '—'
  if (typeof value === 'string') return formatEnumDisplay(meta?.field || null, value)
  return String(value)
}
