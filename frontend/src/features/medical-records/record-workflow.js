import { hasAllowedAction } from '../auth/session.js'

export function nextRecordAction(status) {
  if (status === 'draft') return { status: 'in_progress', label: 'Bắt đầu khám' }
  if (status === 'in_progress') return { status: 'completed', label: 'Hoàn tất hồ sơ' }
  return null
}

export function canCancelRecord(user, record) {
  if (!record || !hasAllowedAction(user, 'records.write')) return false
  if (['completed', 'cancelled'].includes(record.trang_thai)) return false
  if (user?.staff_id && record.assigned_to_current_doctor === true && ['draft', 'in_progress'].includes(record.trang_thai)) {
    return true
  }
  if (user?.patient_id) {
    return String(record.ma_benh_nhan) === String(user.patient_id) && record.trang_thai === 'draft' && record.has_visit === false
  }
  return false
}

export function validateStatusResponse(data, recordId, target) {
  if (!data || data.id !== String(recordId) || data.status !== target) {
    throw new Error('Phản hồi trạng thái chưa hợp lệ. Vui lòng tải lại hồ sơ để kiểm tra trước khi thao tác tiếp.')
  }
  return data
}
