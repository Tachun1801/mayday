import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RecoveryContext } from '../../shared/recovery/context.js'
import { createRecoveryStore } from '../../shared/recovery/store.js'
import { SessionContext } from './context.js'
import { requestApi } from '../../shared/api/business.js'
import { businessPath } from '../../shared/api/business-path.js'
import { clearUnauthorizedHandler, registerUnauthorizedHandler } from '../../shared/api/auth-bridge.js'
import { applyRefreshedTokens, applySessionUserUpdate, classifyRefreshError, createSession, nextRefreshRetryMs, REFRESH_MARGIN_MS, resolveLogoutNotice, shouldSignOutSession } from './session.js'
import { createSessionRefresher, restoreWebSession } from './web-session-refresh.js'
import { clearEmrSessionDrafts } from '../emr/emr-state.js'

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null)
  const [restoringSession, setRestoringSession] = useState(true)
  const [logoutNotice, setLogoutNotice] = useState('')
  const [lastSignedOut, setLastSignedOut] = useState(null)
  const [recoveryStore, setRecoveryStore] = useState(() => createRecoveryStore({ accountId: 'public' }))
  const activeStoreRef = useRef(null)
  const activeSessionRef = useRef(null)

  useEffect(() => {
    activeStoreRef.current = recoveryStore
  }, [recoveryStore])

  useEffect(() => {
    activeSessionRef.current = session
  }, [session])

  const replaceStore = useCallback((accountId, sessionNonce) => {
    activeStoreRef.current?.dispose()
    const nextStore = createRecoveryStore({ accountId, sessionNonce })
    activeStoreRef.current = nextStore
    setRecoveryStore(nextStore)
  }, [])

  const signIn = useCallback((data) => {
    const nextSession = createSession(data)
    activeSessionRef.current = nextSession
    setLogoutNotice('')
    replaceStore(nextSession.user.account_id || 'authenticated', nextSession.id)
    setSession(nextSession)
  }, [replaceStore])

  useEffect(() => {
    const controller = new AbortController()
    restoreWebSession({ request: requestApi, signal: controller.signal })
      .then((data) => { if (data && !controller.signal.aborted && !activeSessionRef.current) signIn(data) })
      .catch(() => { /* Missing, expired, and revoked sessions go through the login guard. */ })
      .finally(() => { if (!controller.signal.aborted) setRestoringSession(false) })
    return () => controller.abort()
  }, [signIn])

  const updateUser = useCallback((user, expectedSessionId) => {
    setSession((current) => {
      const next = applySessionUserUpdate(current, user, expectedSessionId)
      activeSessionRef.current = next
      return next
    })
  }, [])

  const signOut = useCallback((expectedSessionId) => {
    if (typeof expectedSessionId === 'string' && !shouldSignOutSession(activeSessionRef.current, expectedSessionId)) {
      return false
    }
    // A user-initiated sign-out (no session id) also revokes the server session; automatic sign-outs
    // (401, expiry, password change) already mean the session is gone, so no request is sent.
    const current = activeSessionRef.current
    const userInitiated = typeof expectedSessionId !== 'string'
    activeSessionRef.current = null
    setLastSignedOut({
      accountId: current?.user?.account_id ? String(current.user.account_id) : null,
      userInitiated,
    })
    clearEmrSessionDrafts()
    replaceStore('public')
    setSession(null)
    if (userInitiated && current?.token) {
      setLogoutNotice('Đã đăng xuất trên thiết bị này; đang gửi yêu cầu thu hồi phiên trên máy chủ…')
      const baseUrl = import.meta.env.VITE_API_BASE_URL || '/'
      const logoutUrl = `${baseUrl.replace(/\/+$/, '')}/${businessPath('/auth/logout', baseUrl)}`
      const logoutRequest = typeof window !== 'undefined' && typeof window.fetch === 'function'
        ? window.fetch(logoutUrl, {
          method: 'POST',
          credentials: 'include',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${current.token}`,
            'X-Mayday-Web-Session': '1',
          },
          body: '{}',
        }).then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.json()
        })
        : requestApi('/auth/logout', { method: 'POST', token: current.token, data: {}, webSession: true })
      logoutRequest
        .then(() => {
          if (!activeSessionRef.current) setLogoutNotice(resolveLogoutNotice(true))
        })
        .catch(() => {
          if (!activeSessionRef.current) setLogoutNotice(resolveLogoutNotice(false))
        })
    } else {
      setLogoutNotice('')
    }
    return true
  }, [replaceStore])

  const sessionId = session?.id || null
  const refreshToken = session?.refreshToken || null
  const canRefresh = Boolean(session?.canRefresh || refreshToken)
  const expiresAt = session?.expiresAt || 0

  const refresherRef = useRef(null)
  useEffect(() => {
    refresherRef.current = createSessionRefresher({
      getSession: () => activeSessionRef.current,
      request: requestApi,
      onRotated: (data, expectedSessionId) => {
        const next = applyRefreshedTokens(activeSessionRef.current, data, expectedSessionId)
        activeSessionRef.current = next
        setSession((current) => applyRefreshedTokens(current, data, expectedSessionId))
      },
      onAuthFailed: (expectedSessionId) => {
        signOut(expectedSessionId)
      },
    })
    return () => { refresherRef.current = null }
  }, [signOut])

  useEffect(() => {
    if (!sessionId || !canRefresh) {
      clearUnauthorizedHandler()
      return undefined
    }
    const handler = (failedToken) => refresherRef.current?.refresh(failedToken) ?? Promise.resolve(null)
    registerUnauthorizedHandler(handler)
    return () => clearUnauthorizedHandler(handler)
  }, [sessionId, canRefresh])

  useEffect(() => {
    if (!sessionId) return undefined
    if (!canRefresh) {
      const timer = setTimeout(() => signOut(sessionId), Math.max(0, expiresAt - Date.now()))
      return () => clearTimeout(timer)
    }
    let cancelled = false
    let timer = null
    let retryAttempt = 0
    let pendingRetry = false

    const schedule = (delayMs) => {
      if (cancelled) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        void runBackgroundRefresh()
      }, Math.max(0, delayMs))
    }

    const runBackgroundRefresh = async () => {
      if (cancelled) return
      try {
        await refresherRef.current?.refresh()
        retryAttempt = 0
        pendingRetry = false
      } catch (error) {
        if (cancelled) return
        if (classifyRefreshError(error) === 'retry') {
          pendingRetry = true
          const delay = nextRefreshRetryMs(retryAttempt, error?.retryAfterSeconds)
          retryAttempt += 1
          schedule(delay)
        }
      }
    }

    const onWake = () => {
      if (cancelled) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const current = activeSessionRef.current
      if (!current || current.id !== sessionId) return
      if (pendingRetry || Date.now() >= current.expiresAt - REFRESH_MARGIN_MS) {
        if (timer) {
          clearTimeout(timer)
          timer = null
        }
        void runBackgroundRefresh()
      }
    }

    schedule(expiresAt - REFRESH_MARGIN_MS - Date.now())
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onWake)
      window.addEventListener('online', onWake)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onWake)
    }
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onWake)
        window.removeEventListener('online', onWake)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onWake)
      }
    }
  }, [sessionId, canRefresh, expiresAt, signOut])

  const value = useMemo(
    () => ({ session, restoringSession, logoutNotice, lastSignedOut, signIn, signOut, updateUser }),
    [session, restoringSession, logoutNotice, lastSignedOut, signIn, signOut, updateUser],
  )
  return <SessionContext.Provider value={value}>
    <RecoveryContext.Provider value={recoveryStore}>{children}</RecoveryContext.Provider>
  </SessionContext.Provider>
}
