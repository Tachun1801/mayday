export const NOTIFICATION_TYPES = Object.freeze([
  ['DON_THUOC', 'Đơn thuốc'],
  ['KET_QUA_CAN_LAM_SANG', 'Kết quả cận lâm sàng'],
  ['NHAC_TAI_KHAM', 'Nhắc lịch tái khám'],
  ['NHAC_NHAT_KY', 'Nhắc ghi nhật ký'],
  ['HE_THONG', 'Thông báo hệ thống'],
])

const LABELS = new Map(NOTIFICATION_TYPES)

export function notificationTypeLabel(code) {
  return LABELS.get(code) || String(code || '')
}

export function notificationsPath({ page = 1, limit = 20, unreadOnly = false, type = '' } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (unreadOnly) params.set('unread_only', 'true')
  if (type) params.set('type', type)
  return `/notifications?${params.toString()}`
}
