export function parseRetryAfter(headers) {
  const raw = headers?.['retry-after'] ?? headers?.['Retry-After'] ?? headers?.get?.('retry-after')
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 86400) return Math.ceil(raw)
  if (typeof raw === 'string' && /^[1-9]\d{0,4}$/.test(raw.trim())) {
    const seconds = Number(raw.trim())
    return seconds <= 86400 ? seconds : null
  }
  return null
}

function deleteConflictMessage(path = '') {
  if (/\/departments\/[^/?#]+(?:$|\?)/.test(path)) {
    return 'Không thể xóa khoa vì vẫn còn phòng khám hoặc nhân viên đang trực thuộc khoa này.'
  }
  if (/\/branches\/[^/?#]+(?:$|\?)/.test(path)) {
    return 'Không thể xóa chi nhánh vì vẫn còn khoa, phòng khám hoặc nhân viên thuộc chi nhánh này.'
  }
  if (/\/rooms\/[^/?#]+(?:$|\?)/.test(path)) {
    return 'Không thể xóa phòng khám vì phòng đang được phân công cho nhân viên hoặc đã phát sinh phiên khám.'
  }
  if (/\/admin\/roles\/[^/?#]+(?:$|\?)/.test(path)) {
    return 'Không thể xóa vai trò vì vẫn còn tài khoản đang được gán vai trò này.'
  }
  if (/\/catalogs\/drugs\/[^/?#]+(?:$|\?)/.test(path)) {
    return 'Không thể xóa thuốc vì đã có đơn thuốc lâm sàng tham chiếu mã thuốc này.'
  }
  if (/\/catalogs\/wheal-characteristics\/[^/?#]+(?:$|\?)/.test(path)) {
    return 'Không thể xóa đặc điểm sẩn phù vì đã có hồ sơ bệnh án tham chiếu mục này.'
  }
  return null
}

// The API uses the merged response-code table: 1010 covers "already done" (UAS saved today, record completed, ...)
// and 9995 covers wrong/old password, so the request path tells these cases apart.
function messageForError(status, code, retryAfterSeconds, path = '', method = 'GET') {
  if (status === 409 && String(method || '').toUpperCase() === 'DELETE') {
    const specific = deleteConflictMessage(path)
    if (specific) return specific
  }
  if (code === '1010') {
    return /(^|\/)uas(\/|$)/.test(path)
      ? 'Điểm UAS hôm nay đã được ghi nhận.'
      : 'Thao tác này đã được thực hiện trước đó hoặc hồ sơ đã hoàn tất, chỉ được phép xem.'
  }
  if (code === '9995' && /change-password/.test(path)) {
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
  constructor(status, { code = null, retryAfterSeconds = null, path = '', method = 'GET', webRefreshable = false } = {}) {
    const safeCode = typeof code === 'string' && /^[0-9]{4}$/.test(code) ? code : null
    const safeRetry = typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 && retryAfterSeconds <= 86400
      ? Math.ceil(retryAfterSeconds)
      : null
    super(messageForError(status, safeCode, safeRetry, typeof path === 'string' ? path : '', method))
    this.status = status
    this.code = safeCode
    this.retryAfterSeconds = safeRetry
    this.webRefreshable = Boolean(webRefreshable)
  }
}

const AUTH_NO_RETRY_RE = /(?:^|\/)auth\/(login|refresh-token|web-session|logout|signup|forgot-password|verify-otp|reset-password|change-password)(?:$|\?)/

function isWebRefreshableHeader(headers) {
  const raw = headers?.['x-mayday-web-refreshable'] ?? headers?.['X-Mayday-Web-Refreshable'] ?? headers?.get?.('x-mayday-web-refreshable')
  return raw === '1'
}

export async function performRequest(client, path, options = {}) {
  const { token, signal, method = 'GET', data, webSession = false, onUnauthorized = null, _retried = false } = options
  try {
    const response = await client.request({
      url: path, method, signal, data,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(webSession ? { 'X-Mayday-Web-Session': '1' } : {}),
      },
      ...(webSession ? { withCredentials: true } : {}),
    })
    if (response.data?.code !== '1000') {
      throw new ApiError(response.status || 500, { code: response.data?.code, path, method })
    }
    const payload = response.data.data
    if (Array.isArray(payload) && response.data.total !== undefined && response.data.total !== null) {
      const numericTotal = Number(response.data.total)
      if (Number.isFinite(numericTotal)) {
        Object.defineProperty(payload, 'total', { value: numericTotal, enumerable: false, configurable: true })
      }
    }
    return payload
  } catch (error) {
    if (signal?.aborted) throw error
    const apiError = error instanceof ApiError
      ? error
      : new ApiError(error.response?.status || 0, {
        code: error.response?.data?.code,
        retryAfterSeconds: parseRetryAfter(error.response?.headers),
        path,
        method,
        webRefreshable: isWebRefreshableHeader(error.response?.headers),
      })
    if (apiError.status === 401 && token && !_retried && typeof onUnauthorized === 'function' && !AUTH_NO_RETRY_RE.test(path)) {
      const freshToken = await onUnauthorized(token, { signal })
      if (signal?.aborted) throw Object.assign(new Error('Request aborted'), { aborted: true })
      if (freshToken) {
        return performRequest(client, path, { ...options, token: freshToken, _retried: true })
      }
    }
    throw apiError
  }
}
