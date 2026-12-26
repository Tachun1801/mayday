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

const ISO_INTERVAL_RE = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/

export function buildIsoInterval(amount, unit = 'hours') {
  const raw = String(amount ?? '').trim()
  if (!/^\d+$/.test(raw)) return ''
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n <= 0) return ''
  if (unit === 'minutes') return `PT${n}M`
  if (unit === 'hours') return `PT${n}H`
  if (unit === 'days') return `P${n}D`
  if (unit === 'weeks') return `P${n * 7}D`
  if (unit === 'months') return `P${n}M`
  if (unit === 'years') return `P${n}Y`
  return ''
}

export function parseIsoInterval(raw, preferredUnit = null) {
  if (raw === null || raw === undefined || raw === '') {
    return { amount: '', unit: 'hours', complex: false, raw: '' }
  }
  if (isPlainObject(raw)) {
    const entries = [
      ['years', raw.years || 0],
      ['months', raw.months || 0],
      ['days', raw.days || 0],
      ['hours', raw.hours || 0],
      ['minutes', raw.minutes || 0],
      ['seconds', (raw.seconds || 0) + (raw.milliseconds || 0) / 1000],
    ].filter(([, val]) => Number.isFinite(val) && val > 0)
    if (entries.length === 0) return { amount: '', unit: 'hours', complex: false, raw: '' }
    if (entries.length === 1 && entries[0][0] !== 'seconds' && Number.isInteger(entries[0][1])) {
      const [u, val] = entries[0]
      if (u === 'days' && val % 7 === 0 && preferredUnit !== 'days') {
        return { amount: String(val / 7), unit: 'weeks', complex: false, raw: `P${val}D` }
      }
      return { amount: String(val), unit: u, complex: false, raw: buildIsoInterval(val, u) }
    }
    return { amount: '', unit: 'hours', complex: true, raw: formatInterval(raw) }
  }
  const text = String(raw).trim()
  if (!text) return { amount: '', unit: 'hours', complex: false, raw: '' }
  const match = ISO_INTERVAL_RE.exec(text)
  if (!match) return { amount: '', unit: 'hours', complex: true, raw: text }
  const [, y, mo, d, h, mi, s] = match
  const nonZero = [
    ['years', y ? Number(y) : 0],
    ['months', mo ? Number(mo) : 0],
    ['days', d ? Number(d) : 0],
    ['hours', h ? Number(h) : 0],
    ['minutes', mi ? Number(mi) : 0],
    ['seconds', s ? Number(s) : 0],
  ].filter(([, val]) => Number.isFinite(val) && val > 0)
  if (nonZero.length === 0) return { amount: '', unit: 'hours', complex: false, raw: '' }
  if (nonZero.length === 1 && nonZero[0][0] !== 'seconds' && Number.isInteger(nonZero[0][1])) {
    const [u, val] = nonZero[0]
    if (u === 'days' && val % 7 === 0 && preferredUnit !== 'days') {
      return { amount: String(val / 7), unit: 'weeks', complex: false, raw: text }
    }
    return { amount: String(val), unit: u, complex: false, raw: text }
  }
  return { amount: '', unit: 'hours', complex: true, raw: text }
}

export function formatLabRatio(raw) {
  if (raw === null || raw === undefined || raw === '') return null
  const num = Number(raw)
  if (!Number.isFinite(num) || num < 0) return null
  return String(Number(num.toFixed(2)))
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

export function formatDeviceLabel(raw) {
  if (raw === null || raw === undefined) return 'Thiết bị không xác định'
  const text = String(raw).trim()
  if (!text) return 'Thiết bị không xác định'
  if (text.length <= 48 && !/Mozilla\/|AppleWebKit\/|Gecko\//i.test(text)) return text
  const browser = /Edg\//i.test(text)
    ? 'Edge'
    : /OPR\/|Opera/i.test(text)
      ? 'Opera'
      : /Chrome\/|CriOS\//i.test(text)
        ? 'Chrome'
        : /Firefox\/|FxiOS\//i.test(text)
          ? 'Firefox'
          : /Safari\//i.test(text)
            ? 'Safari'
            : 'Trình duyệt web'
  const os = /Windows/i.test(text)
    ? 'Windows'
    : /iPhone|iPad|iOS/i.test(text)
      ? 'iOS'
      : /Android/i.test(text)
        ? 'Android'
        : /Mac OS X|Macintosh/i.test(text)
          ? 'macOS'
          : /Linux/i.test(text)
            ? 'Linux'
            : ''
  return os ? `${browser} trên ${os}` : browser
}

export function getInitials(fullName, fallback = 'DM') {
  const cleaned = String(fullName || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim()
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (!parts.length) return fallback
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase()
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

export function formatFirstExam(timestamp, date) {
  if (timestamp) return showValue(timestamp)
  const parts = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : ''
}

export const firstExamField = ['thoi_diem_kham_lan_dau', 'Khám lần đầu', {
  render: (timestamp, record) => formatFirstExam(timestamp, record.ngay_kham_lan_dau),
}]
