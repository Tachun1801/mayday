let nextSessionSequence = 0

export function createSession(data, now = Date.now(), sessionId = `session-${++nextSessionSequence}`) {
  if (typeof data?.token !== 'string' || !data.token || !data.user_info ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
    throw new Error('Phản hồi đăng nhập không hợp lệ.')
  }
  if (!data.user_info.staff_id && !data.user_info.patient_id) throw new Error('Tài khoản chưa có hồ sơ nhân viên hoặc bệnh nhân được hỗ trợ.')
  return { id: String(sessionId), token: data.token, user: data.user_info, expiresAt: now + data.expires_in * 1000 }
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

export function isValidClientPassword(password) {
  if (typeof password !== 'string' || password.includes('\0') || !password.trim()) return false
  const bytes = new TextEncoder().encode(password).length
  return bytes >= 12 && bytes <= 72
}

export function sessionHome(user) {
  return user?.staff_id ? '/patients' : user?.patient_id ? '/portal' : '/login'
}

export function isSessionActive(session, now = Date.now()) {
  return Boolean(session?.token && session.expiresAt > now)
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
