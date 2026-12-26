const STATUS_LABELS = new Map([
  ['CHO_KET_QUA', 'Chờ kết quả'],
  ['MOT_PHAN', 'Có một phần kết quả'],
  ['CO_KET_QUA', 'Đã có kết quả'],
  ['HOAN_THANH', 'Hoàn thành'],
  ['HUY', 'Đã hủy'],
])

const PRIORITY_LABELS = new Map([
  ['THUONG', 'Thường'],
  ['KHAN', 'Khẩn'],
])

export function labStatusLabel(status) {
  return STATUS_LABELS.get(status) || String(status || '')
}

export function labPriorityLabel(priority) {
  return PRIORITY_LABELS.get(priority) || String(priority || '')
}

export function buildLabRequestPayload({ recordId, visitId = null, codes, priority = 'THUONG', reason = '', note = '' }) {
  const unique = [...new Set((Array.isArray(codes) ? codes : []).map((code) => String(code || '').trim().toUpperCase()).filter(Boolean))]
  if (!unique.length) throw new Error('Vui lòng chọn ít nhất một mục xét nghiệm.')
  const normalizedPriority = String(priority || 'THUONG').trim().toUpperCase()
  if (!['THUONG', 'KHAN'].includes(normalizedPriority)) throw new Error('Mức độ ưu tiên không hợp lệ.')
  const payload = { medical_record_id: String(recordId), items: unique, priority: normalizedPriority }
  const cleanVisitId = visitId != null ? String(visitId).trim() : ''
  if (cleanVisitId) payload.visit_id = cleanVisitId
  const cleanReason = String(reason || '').trim()
  const cleanNote = String(note || '').trim()
  if (cleanReason) payload.reason = cleanReason
  if (cleanNote) payload.note = cleanNote
  return payload
}
