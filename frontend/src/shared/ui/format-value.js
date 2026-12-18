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

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/
const VN_OFFSET_MS = 7 * 60 * 60 * 1000

function pad2(num) {
  return String(num).padStart(2, '0')
}

export function formatVietnamTimestamp(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!ISO_TIMESTAMP_RE.test(trimmed)) return null
  const parsed = new Date(trimmed)
  if (!Number.isFinite(parsed.getTime())) return null
  const vn = new Date(parsed.getTime() + VN_OFFSET_MS)
  return `${pad2(vn.getUTCDate())}/${pad2(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${pad2(vn.getUTCHours())}:${pad2(vn.getUTCMinutes())}`
}

export function showValue(value, meta) {
  if (meta?.type === 'interval') return formatInterval(value)
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  if (typeof value === 'object') return '—'
  if (typeof value === 'string') {
    const vnTime = formatVietnamTimestamp(value)
    if (vnTime) return vnTime
    return formatEnumDisplay(meta?.field || null, value)
  }
  return String(value)
}
