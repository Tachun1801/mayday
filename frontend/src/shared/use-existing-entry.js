import { useEffect, useState } from 'react'
import { useSession } from './session/context.js'
import { requestApi } from './api/business.js'
import { buildExistingEntryKey, findExistingEntry } from './existing-entry.js'

export function useExistingEntry(path, keyField, keyValue, { enabled = true, refreshKey = 0 } = {}) {
  const { session, signOut } = useSession()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const token = session?.token, sessionId = session?.id
  const key = buildExistingEntryKey(path, keyField, keyValue, sessionId || token, attempt, { enabled, refreshKey })
  useEffect(() => {
    if (!key) return undefined
    const controller = new AbortController()
    findExistingEntry((page) => requestApi(`${path}?page=${page}&limit=100`, { token, signal: controller.signal }), keyField, keyValue)
      .then((entry) => { if (!controller.signal.aborted) setResult({ key, entry }) })
      .catch((error) => {
        if (controller.signal.aborted) return
        if (error.status === 401) signOut(sessionId)
        setResult({ key, error: error.message })
      })
    return () => controller.abort()
  }, [path, keyField, keyValue, key, token, sessionId, signOut])
  if (!key) return { loading: false, entry: undefined, error: undefined, retry: () => setAttempt((value) => value + 1) }
  const current = result?.key === key ? result : null
  return { loading: !current, entry: current?.entry, error: current?.error, retry: () => setAttempt((value) => value + 1) }
}
