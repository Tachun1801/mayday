let nextSessionSequence = 0

export function createSession(data, now = Date.now(), sessionId = `session-${++nextSessionSequence}`) {
  if (typeof data?.token !== 'string' || !data.token || !data.user_info ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
    throw new Error('Phản hồi đăng nhập không hợp lệ.')
  }
  if (!data.user_info.staff_id && !data.user_info.patient_id) throw new Error('Tài khoản chưa có hồ sơ nhân viên hoặc bệnh nhân được hỗ trợ.')
  const refreshToken = typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : null
  const canRefresh = Boolean(refreshToken || data.can_refresh === true)
  return { id: String(sessionId), token: data.token, refreshToken, canRefresh, user: data.user_info, expiresAt: now + data.expires_in * 1000,
    ...(data.web_session_id ? { webSessionId: data.web_session_id } : {}) }
}

// Refresh-token rotation: the same client session keeps its id and user, and only the credentials change.
// Refuse the entire update if web_session_id or user_info.account_id belongs to a different session/account.
export function applyRefreshedTokens(currentSession, data, expectedSessionId, now = Date.now()) {
  if (!currentSession || typeof expectedSessionId !== 'string' || currentSession.id !== expectedSessionId) return currentSession
  const nextRefreshToken = typeof data?.refresh_token === 'string' && data.refresh_token ? data.refresh_token : null
  const canRefresh = Boolean(nextRefreshToken || data?.can_refresh === true)
  if (typeof data?.token !== 'string' || !data.token || !canRefresh ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0) return currentSession
  if (currentSession.webSessionId && data.web_session_id && String(data.web_session_id) !== String(currentSession.webSessionId)) {
    return currentSession
  }
  const candidateUser = data.user_info
  if (candidateUser?.account_id && currentSession.user?.account_id && String(candidateUser.account_id) !== String(currentSession.user.account_id)) {
    return currentSession
  }
  const nextUser = candidateUser && (candidateUser.staff_id || candidateUser.patient_id)
    ? candidateUser
    : currentSession.user
  return {
    ...currentSession,
    token: data.token,
    refreshToken: nextRefreshToken,
    canRefresh,
    user: nextUser,
    expiresAt: now + data.expires_in * 1000,
    ...(data.web_session_id ? { webSessionId: data.web_session_id } : {}),
  }
}

// Refresh shortly before the access token expires; the margin keeps requests in flight valid.
export const REFRESH_MARGIN_MS = 30000

export function classifyRefreshError(error) {
  const status = error?.status
  if (status === 401 || status === 403 || status === 400) return 'sign_out'
  return 'retry'
}

export function nextRefreshRetryMs(attempt = 0, retryAfterSeconds = null) {
  if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return Math.min(Math.ceil(retryAfterSeconds) * 1000, 60000)
  }
  const safeAttempt = Number.isInteger(attempt) && attempt > 0 ? attempt : 0
  return Math.min(5000 * (2 ** safeAttempt), 30000)
}

export function applySessionUserUpdate(currentSession, user, expectedSessionId) {
  if (!currentSession || (!user?.staff_id && !user?.patient_id)) return currentSession
  if (typeof expectedSessionId !== 'string' || !expectedSessionId || currentSession.id !== expectedSessionId) {
    return currentSession
  }
  if (currentSession.user?.account_id && user.account_id && String(currentSession.user.account_id) !== String(user.account_id)) {
    return currentSession
  }
  return { ...currentSession, user }
}

export function shouldSignOutSession(currentSession, expectedSessionId) {
  if (!currentSession) return false
  if (typeof expectedSessionId !== 'string') return true
  return Boolean(expectedSessionId && currentSession.id === expectedSessionId)
}

export function resolveLogoutNotice(revokedOnServer) {
  return revokedOnServer
    ? 'Đã đăng xuất và thu hồi phiên trên máy chủ.'
    : 'Đã đăng xuất trên thiết bị này; chưa xác nhận được việc thu hồi phiên trên máy chủ.'
}

export function isValidClientPassword(password) {
  if (typeof password !== 'string' || password.includes('\0') || !password.trim()) return false
  const bytes = new TextEncoder().encode(password).length
  return bytes >= 6 && bytes <= 72
}

export function sessionHome(user) {
  if (user?.staff_id) {
    if (!Array.isArray(user.allowed_actions)) return '/patients'
    const allowed = allowedActions(user)
    if (isDoctorRole(user) && allowed.includes('records.read')) return '/emr'
    if (!isDoctorRole(user) && !isNurseRole(user) && (allowed.includes('accounts.read') || allowed.includes('permissions.read'))) return '/admin'
    if (isAdminRole(user)) {
      if (allowed.includes('accounts.write')) return '/medical-records'
      if (allowed.includes('facilities.read')) return '/facilities'
      if (allowed.includes('catalogs.read')) return '/drugs'
      return '/profile'
    }
    if (allowed.includes('patients.read')) return '/patients'
    if (canAccessQueue(user)) return '/consultations/queue'
    if (allowed.includes('records.read')) return '/medical-records'
    if (allowed.includes('facilities.read')) return '/facilities'
    if (allowed.includes('catalogs.read')) return '/drugs'
    return '/profile'
  }
  return user?.patient_id ? '/portal' : '/login'
}

export function isDoctorRole(user) {
  return user?.role_name === 'bac_si'
}

export function isAdminRole(user) {
  return user?.role_name === 'admin'
}

export function isNurseRole(user) {
  return user?.role_name === 'dieu_duong'
}

export function canActAsTreatingDoctor(user) {
  return Boolean(user?.staff_id && isDoctorRole(user) && hasAllowedAction(user, 'records.write'))
}

export function canAccessEmr(user) {
  return Boolean(user?.staff_id && isDoctorRole(user) && hasAllowedAction(user, 'records.read'))
}

export function canAccessQueue(user) {
  return Boolean(user?.staff_id && !isAdminRole(user) && hasAllAllowedActions(user, ['patients.write', 'records.write']))
}

export function canAccessFacilities(user) {
  return Boolean(user?.staff_id && (hasAllowedAction(user, 'facilities.read') || hasAllowedAction(user, 'accounts.read')))
}

export function canAccessAnalytics(user) {
  return Boolean(
    user?.staff_id
    && (isDoctorRole(user) || isAdminRole(user))
    && (hasAllowedAction(user, 'records.read') || hasAllowedAction(user, 'facilities.read') || hasAllowedAction(user, 'accounts.read')),
  )
}

export function isStaffPathCompatible(user, path) {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return false
  if (path.startsWith('/portal')) return Boolean(user?.patient_id)
  if (/^\/emr(?:\/|\?|$)/.test(path)) return canAccessEmr(user)
  if (/^\/(?:patients\/new|patients\/first-contact)(?:\/|\?|$)/.test(path)) {
    return Boolean(canActAsTreatingDoctor(user) && hasAllowedAction(user, 'patients.write'))
  }
  if (/^\/medical-records\/[^/?#]+\/visits(?:\/|\?|$)/.test(path)) return isDoctorRole(user)
  if (/^\/system(?:\/|\?|$)/.test(path)) return isAdminRole(user)
  if (/^\/admin(?:\/|\?|$)/.test(path)) {
    return Boolean(
      user?.staff_id
      && !isDoctorRole(user)
      && !isNurseRole(user)
      && (hasAllowedAction(user, 'accounts.read')
        || hasAllowedAction(user, 'permissions.read')
        || hasAllowedAction(user, 'accounts.write')
        || hasAllowedAction(user, 'permissions.write')),
    )
  }
  if (/^\/consultations\/queue(?:\/|\?|$)/.test(path)) return canAccessQueue(user)
  if (/^\/analytics(?:\/|\?|$)/.test(path)) return canAccessAnalytics(user)
  if (/^\/facilities(?:\/|\?|$)/.test(path)) return canAccessFacilities(user)
  if (/^\/(?:drugs|templates)(?:\/|\?|$)/.test(path)) return hasAllowedAction(user, 'catalogs.read')
  if (/^\/patients(?:\/|\?|$)/.test(path)) return hasAllowedAction(user, 'patients.read')
  if (/^\/medical-records(?:\/|\?|$)/.test(path)) {
    return isAdminRole(user) ? hasAllowedAction(user, 'accounts.write') : hasAllowedAction(user, 'records.read')
  }
  return true
}

export function isSessionActive(session, now = Date.now()) {
  return Boolean(session?.token && (session.canRefresh || session.expiresAt > now))
}

export function allowedActions(user) {
  if (!Array.isArray(user?.allowed_actions)) return []
  return [...new Set(user.allowed_actions.filter((action) => typeof action === 'string' && action.trim()))]
}

export function hasAllowedAction(user, action) {
  return typeof action === 'string' && action.length > 0 && allowedActions(user).includes(action)
}

export function hasAllAllowedActions(user, actions) {
  if (!Array.isArray(actions) || !actions.length) return false
  const allowed = allowedActions(user)
  return actions.every((action) => typeof action === 'string' && action.length > 0 && allowed.includes(action))
}

export function isOwnPatientRecord(item, user) {
  if (!item || !user?.patient_id) return false
  const itemPatientId = item.patient_id ?? item.ma_benh_nhan ?? null
  if (!itemPatientId) return false
  return String(itemPatientId) === String(user.patient_id)
}
