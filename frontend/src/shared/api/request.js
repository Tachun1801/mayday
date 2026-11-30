export function parseRetryAfter(headers) {
  const raw = headers?.['retry-after'] ?? headers?.['Retry-After'] ?? headers?.get?.('retry-after')
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 86400) return Math.ceil(raw)
  if (typeof raw === 'string' && /^[1-9]\d{0,4}$/.test(raw.trim())) {
    const seconds = Number(raw.trim())
    return seconds <= 86400 ? seconds : null
  }
  return null
}

function messageForError(status, code, retryAfterSeconds) {
  if (code === '5002') return 'Điểm UAS hôm nay đã được ghi nhận.'
  if (code === '4003') return 'Hồ sơ đã hoàn tất, chỉ được phép xem.'
  if (code === '3009') {
    return status === 409
      ? 'Mật khẩu vừa được thay đổi ở phiên khác. Vui lòng đăng nhập lại.'
      : 'Mật khẩu hiện tại không đúng.'
  }
  if (status === 429) {
    return retryAfterSeconds
      ? `Thao tác quá nhanh. Vui lòng chờ ${retryAfterSeconds} giây trước khi thử lại.`
      : 'Thao tác quá nhanh. Vui lòng chờ ít phút trước khi thử lại.'
  }
  return status === 400 ? 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.'
    : status === 409 ? 'Thông tin bị trùng hoặc trạng thái đã thay đổi. Vui lòng kiểm tra lại.'
      : status === 401 ? 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
        : status === 403 ? 'Bạn không có quyền truy cập nội dung này.'
          : status === 404 ? 'Không tìm thấy dữ liệu yêu cầu.'
            : 'Chưa thể xử lý yêu cầu. Vui lòng kiểm tra dữ liệu trước khi thử lại.'
}

export class ApiError extends Error {
  constructor(status, { code = null, retryAfterSeconds = null } = {}) {
    const safeCode = typeof code === 'string' && /^[0-9]{4}$/.test(code) ? code : null
    const safeRetry = typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 && retryAfterSeconds <= 86400
      ? Math.ceil(retryAfterSeconds)
      : null
    super(messageForError(status, safeCode, safeRetry))
    this.status = status
    this.code = safeCode
    this.retryAfterSeconds = safeRetry
  }
}

export async function performRequest(client, path, { token, signal, method = 'GET', data } = {}) {
  try {
    const response = await client.request({
      url: path, method, signal, data,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (response.data?.code !== '1000') {
      throw new ApiError(response.status || 500, { code: response.data?.code })
    }
    return response.data.data
  } catch (error) {
    if (signal?.aborted) throw error
    if (error instanceof ApiError) throw error
    throw new ApiError(error.response?.status || 0, {
      code: error.response?.data?.code,
      retryAfterSeconds: parseRetryAfter(error.response?.headers),
    })
  }
}
