// A missing row is established only after every page has been read successfully.
export function buildExistingEntryKey(path, keyField, keyValue, sessionKey, attempt, { enabled = true, refreshKey = 0 } = {}) {
  if (!enabled || !path || keyValue === undefined || keyValue === null || keyValue === '') return null
  return `${path}:${keyField}:${keyValue}:${sessionKey}:${refreshKey}:${attempt}`
}

export async function findExistingEntry(fetchPage, keyField, keyValue) {
  for (let page = 1; page <= 500; page += 1) {
    const data = await fetchPage(page)
    if (!Array.isArray(data?.items) || !Number.isSafeInteger(data.total) || data.total < 0 ||
        data.page !== page || !Number.isSafeInteger(data.limit) || data.limit <= 0) {
      throw new Error('Phản hồi kiểm tra bản ghi đã lưu không hợp lệ.')
    }
    const found = data.items.find((row) => String(row[keyField]) === String(keyValue))
    if (found) return found
    if (!data.items.length && (page - 1) * data.limit < data.total) throw new Error('Chưa đọc đủ lịch sử đã lưu.')
    if (page * data.limit >= data.total) return null
    if (!data.items.length) throw new Error('Chưa đọc đủ lịch sử đã lưu.')
  }
  throw new Error('Lịch sử quá lớn để xác minh. Vui lòng liên hệ cơ sở y tế.')
}
