function toNumber(value, min, max) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  if (!Number.isFinite(num) || num < min || num > max) return null
  return num
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : null
}

export function normalizeUasSeries(items) {
  if (!Array.isArray(items)) return []
  const points = []
  for (const row of items) {
    if (row?.trang_thai_ngay != null && row.trang_thai_ngay !== 'HOP_LE') continue
    const date = validDate(row?.ngay_cham_diem)
    const hss = toNumber(row?.diem_san_phu_hss, 0, 3)
    const iss = toNumber(row?.diem_ngua_iss, 0, 3)
    const uas = toNumber(row?.diem_uas_ngay, 0, 6)
    if (!date || hss === null || iss === null || uas === null) continue
    points.push({ date, hss, iss, uas })
  }
  return points.sort((a, b) => a.date.localeCompare(b.date))
}

export function normalizeAasSeries(items) {
  if (!Array.isArray(items)) return []
  const points = []
  for (const row of items) {
    const date = validDate(row?.ngay_theo_doi)
    const score = toNumber(row?.diem_aas_ngay, 0, 12)
    if (!date || score === null) continue
    points.push({ date, score, hasSwelling: Boolean(row?.co_dot_sung_phu) })
  }
  return points.sort((a, b) => a.date.localeCompare(b.date))
}

export function buildPolylinePoints(values, { width = 480, height = 160, padX = 32, padY = 18, maxY = 6 } = {}) {
  if (!Array.isArray(values) || !values.length || maxY <= 0) return ''
  const plotW = Math.max(1, width - padX * 2)
  const plotH = Math.max(1, height - padY * 2)
  const count = values.length
  return values.map((val, idx) => {
    const x = count === 1 ? padX + plotW / 2 : padX + (idx / (count - 1)) * plotW
    const clamped = Math.max(0, Math.min(maxY, Number(val) || 0))
    const y = padY + plotH - (clamped / maxY) * plotH
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}
