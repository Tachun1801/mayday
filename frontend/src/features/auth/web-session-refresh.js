import { ApiError } from '../../shared/api/request.js'
import { classifyRefreshError } from './session.js'

export const WEB_SESSION_LOCK_NAME = 'mayday-web-session-refresh'

function withWebSessionLock(locks, work) {
  if (locks && typeof locks.request === 'function') {
    return locks.request(WEB_SESSION_LOCK_NAME, work)
  }
  return work()
}

function matchesActiveIdentity(current, payload) {
  if (current.webSessionId && payload?.web_session_id && String(payload.web_session_id) !== String(current.webSessionId)) {
    return false
  }
  if (current.user?.account_id && payload?.user_info?.account_id && String(payload.user_info.account_id) !== String(current.user.account_id)) {
    return false
  }
  return true
}

export async function restoreWebSession({ request, signal, locks = globalThis.navigator?.locks }) {
  return withWebSessionLock(locks, async () => {
    if (signal?.aborted) return null
    try {
      return await request('/auth/web-session', { signal, webSession: true })
    } catch (error) {
      if (signal?.aborted) throw error
      if (error?.status !== 401 || error?.webRefreshable !== true) throw error
      return request('/auth/refresh-token', { method: 'POST', data: {}, signal, webSession: true })
    }
  })
}

export function createSessionRefresher({
  getSession,
  request,
  locks = globalThis.navigator?.locks,
  onRotated,
  onAuthFailed,
}) {
  let inFlight = null

  async function refresh(failedToken = null) {
    const current = getSession()
    if (!current || !current.canRefresh) return null
    if (failedToken && current.token && current.token !== failedToken) {
      return current.token
    }
    const sessionId = current.id
    if (inFlight && inFlight.sessionId === sessionId) {
      return inFlight.promise
    }

    const promise = withWebSessionLock(locks, async () => {
      const latest = getSession()
      if (!latest || latest.id !== sessionId || !latest.canRefresh) return null
      if (failedToken && latest.token && latest.token !== failedToken) {
        return latest.token
      }

      if (!latest.refreshToken) {
        const saved = await request('/auth/web-session', { webSession: true }).catch(() => null)
        const afterCheck = getSession()
        if (!afterCheck || afterCheck.id !== sessionId) return null
        if (saved && saved.token && saved.token !== latest.token) {
          if (!matchesActiveIdentity(afterCheck, saved)) {
            throw new ApiError(401)
          }
          onRotated?.(saved, sessionId)
          return saved.token
        }
      }

      const payload = latest.refreshToken ? { refresh_token: latest.refreshToken } : {}
      const rotated = await request('/auth/refresh-token', { method: 'POST', data: payload, webSession: true })
      const afterRotate = getSession()
      if (!afterRotate || afterRotate.id !== sessionId) return null
      if (!rotated || typeof rotated.token !== 'string' || !rotated.token || !matchesActiveIdentity(afterRotate, rotated)) {
        throw new ApiError(401)
      }
      onRotated?.(rotated, sessionId)
      return rotated.token
    })
      .catch((error) => {
        const latest = getSession()
        if (latest && latest.id === sessionId && classifyRefreshError(error) === 'sign_out') {
          onAuthFailed?.(sessionId)
        }
        throw error
      })
      .finally(() => {
        if (inFlight?.promise === promise) {
          inFlight = null
        }
      })

    inFlight = { sessionId, promise }
    return promise
  }

  return { refresh }
}
