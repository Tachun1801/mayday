import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RecoveryContext } from '../../shared/recovery/context.js'
import { createRecoveryStore } from '../../shared/recovery/store.js'
import { SessionContext } from './context.js'
import { requestApi } from '../../shared/api/business.js'
import { applyRefreshedTokens, applySessionUserUpdate, createSession, REFRESH_MARGIN_MS, shouldSignOutSession } from './session.js'

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null)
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
    replaceStore(nextSession.user.account_id || 'authenticated', nextSession.id)
    setSession(nextSession)
  }, [replaceStore])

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
    if (typeof expectedSessionId !== 'string' && current?.token) {
      requestApi('/auth/logout', { method: 'POST', token: current.token, data: {} }).catch(() => {})
    }
    activeSessionRef.current = null
    replaceStore('public')
    setSession(null)
    return true
  }, [replaceStore])

  useEffect(() => {
    if (!session) return undefined
    const currentId = session.id
    if (!session.refreshToken) {
      const timer = setTimeout(() => signOut(currentId), Math.max(0, session.expiresAt - Date.now()))
      return () => clearTimeout(timer)
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const data = await requestApi('/auth/refresh-token', { method: 'POST', data: { refresh_token: session.refreshToken } })
        if (cancelled) return
        setSession((current) => {
          const next = applyRefreshedTokens(current, data, currentId)
          activeSessionRef.current = next
          return next
        })
      } catch {
        if (!cancelled) signOut(currentId)
      }
    }, Math.max(0, session.expiresAt - REFRESH_MARGIN_MS - Date.now()))
    return () => { cancelled = true; clearTimeout(timer) }
  }, [session, signOut])

  const value = useMemo(() => ({ session, signIn, signOut, updateUser }), [session, signIn, signOut, updateUser])
  return <SessionContext.Provider value={value}>
    <RecoveryContext.Provider value={recoveryStore}>{children}</RecoveryContext.Provider>
  </SessionContext.Provider>
}
