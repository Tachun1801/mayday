import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RecoveryContext } from '../../shared/recovery/context.js'
import { createRecoveryStore } from '../../shared/recovery/store.js'
import { SessionContext } from './context.js'
import { requestApi } from '../../shared/api/business.js'
import { applyRefreshedTokens, applySessionUserUpdate, createSession, REFRESH_MARGIN_MS, resolveLogoutNotice, shouldSignOutSession } from './session.js'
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
    requestApi('/auth/web-session', { signal: controller.signal, webSession: true })
      .then((data) => { if (!controller.signal.aborted && !activeSessionRef.current) signIn(data) })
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
      requestApi('/auth/logout', { method: 'POST', token: current.token, data: {}, webSession: true })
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
  const activeToken = session?.token || null
  const refreshToken = session?.refreshToken || null
  const canRefresh = Boolean(session?.canRefresh || refreshToken)
  const expiresAt = session?.expiresAt || 0

  useEffect(() => {
    if (!sessionId) return undefined
    if (!canRefresh) {
      const timer = setTimeout(() => signOut(sessionId), Math.max(0, expiresAt - Date.now()))
      return () => clearTimeout(timer)
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const refresh = async () => {
          if (cancelled) return null
          const saved = await requestApi('/auth/web-session', { webSession: true }).catch(() => null)
          if (cancelled) return null
          if (saved && saved.token && saved.token !== activeToken) {
            return saved.web_session_id === activeSessionRef.current?.webSessionId ? saved : null
          }
          const payload = refreshToken ? { refresh_token: refreshToken } : {}
          return requestApi('/auth/refresh-token', { method: 'POST', data: payload, webSession: true })
        }
        const data = globalThis.navigator?.locks
          ? await globalThis.navigator.locks.request('mayday-web-session-refresh', refresh)
          : await refresh()
        if (cancelled) return
        if (!data) { signOut(sessionId); return }
        setSession((current) => {
          const next = applyRefreshedTokens(current, data, sessionId)
          activeSessionRef.current = next
          return next
        })
      } catch {
        if (!cancelled) signOut(sessionId)
      }
    }, Math.max(0, expiresAt - REFRESH_MARGIN_MS - Date.now()))
    return () => { cancelled = true; clearTimeout(timer) }
  }, [sessionId, activeToken, refreshToken, canRefresh, expiresAt, signOut])

  const value = useMemo(
    () => ({ session, restoringSession, logoutNotice, lastSignedOut, signIn, signOut, updateUser }),
    [session, restoringSession, logoutNotice, lastSignedOut, signIn, signOut, updateUser],
  )
  return <SessionContext.Provider value={value}>
    <RecoveryContext.Provider value={recoveryStore}>{children}</RecoveryContext.Provider>
  </SessionContext.Provider>
}
