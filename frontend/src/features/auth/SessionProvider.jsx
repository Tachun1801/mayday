import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RecoveryContext } from '../../shared/recovery/context.js'
import { createRecoveryStore } from '../../shared/recovery/store.js'
import { SessionContext } from './context.js'
import { applySessionUserUpdate, createSession, shouldSignOutSession } from './session.js'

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
    activeSessionRef.current = null
    replaceStore('public')
    setSession(null)
    return true
  }, [replaceStore])

  useEffect(() => {
    if (!session) return undefined
    const currentId = session.id
    const timer = setTimeout(() => signOut(currentId), Math.max(0, session.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [session, signOut])

  const value = useMemo(() => ({ session, signIn, signOut, updateUser }), [session, signIn, signOut, updateUser])
  return <SessionContext.Provider value={value}>
    <RecoveryContext.Provider value={recoveryStore}>{children}</RecoveryContext.Provider>
  </SessionContext.Provider>
}
