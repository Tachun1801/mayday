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

// `GET /notifications` returns an array (Sheet notif01) with paging in `meta`; the page works with {items,total,unread_count}.
export function normalizeInbox(data) {
  if (Array.isArray(data)) {
    const meta = data.meta || {}
    return { items: data, total: Number(meta.total ?? data.length), unread_count: Number(meta.unread_count ?? 0) }
  }
  return data || { items: [], total: 0, unread_count: 0 }
}

// is_read is "0"/"1" in the API; older fixtures use booleans.
export function isNotificationRead(item) {
  return item?.is_read === '1' || item?.is_read === true
}
