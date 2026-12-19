import { useCallback, useEffect, useRef, useState } from 'react'
import { requestApi } from './api/business.js'
import { useSession } from './session/context.js'

export function useResource(path, { refreshKey = 0, enabled = true } = {}) {
  const { session, signOut } = useSession()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const sequenceRef = useRef(0)
  const activeControllerRef = useRef(null)
  const tokenRef = useRef(session?.token)
  useEffect(() => {
    tokenRef.current = session?.token
  }, [session?.token])
  const sessionId = session?.id
  const resourceKey = `${path}:${sessionId || (session?.token ? 'anon-token' : '')}`
  const requestKey = `${resourceKey}:${attempt}:${refreshKey}`

  const executeFetch = useCallback(({ signal: externalSignal, isManualRefetch = false, path: overridePath = null } = {}) => {
    const targetPath = overridePath || path
    const expectedSessionId = sessionId
    activeControllerRef.current?.abort()
    const controller = new AbortController()
    activeControllerRef.current = controller
    const seq = ++sequenceRef.current
    const targetRequestKey = isManualRefetch ? `${resourceKey}:manual:${seq}` : requestKey

    let removeExternalAbort = null
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort()
      } else {
        const onAbort = () => controller.abort()
        externalSignal.addEventListener('abort', onAbort, { once: true })
        removeExternalAbort = () => externalSignal.removeEventListener('abort', onAbort)
      }
    }

    return requestApi(targetPath, { token: tokenRef.current, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || externalSignal?.aborted) {
          throw Object.assign(new Error('Request aborted'), { aborted: true })
        }
        if (seq === sequenceRef.current && (!overridePath || overridePath === path)) {
          setResult({ key: requestKey, manualKey: isManualRefetch ? targetRequestKey : null, resourceKey, data, error: null })
        }
        return data
      })
      .catch((error) => {
        if (controller.signal.aborted || externalSignal?.aborted || error?.aborted) {
          throw Object.assign(new Error('Request aborted'), { aborted: true })
        }
        if (error.status === 401) {
          signOut(expectedSessionId)
        } else if (seq === sequenceRef.current && !isManualRefetch) {
          setResult((prev) => (prev?.resourceKey === resourceKey && prev?.data != null
            ? prev
            : { key: requestKey, manualKey: null, resourceKey, data: null, error: error.message }))
        }
        throw error
      })
      .finally(() => {
        removeExternalAbort?.()
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null
        }
      })
  }, [path, sessionId, resourceKey, requestKey, signOut])

  useEffect(() => {
    if (!enabled || !path) return undefined
    executeFetch().catch(() => { })
    return () => {
      activeControllerRef.current?.abort()
    }
  }, [enabled, path, executeFetch])

  const refetch = useCallback(({ signal, path: overridePath } = {}) => executeFetch({ signal, path: overridePath, isManualRefetch: true }), [executeFetch])

  const applyData = useCallback((data) => {
    const seq = ++sequenceRef.current
    setResult({ key: requestKey, manualKey: `${resourceKey}:applied:${seq}`, resourceKey, data, error: null })
  }, [requestKey, resourceKey])

  const sameResource = result?.resourceKey === resourceKey
  const settledCurrentKey = sameResource && (result?.key === requestKey || Boolean(result?.manualKey))
  const hasReusableData = sameResource && result?.data != null && !result?.error
  return {
    loading: enabled ? (!settledCurrentKey && !hasReusableData) : false,
    data: hasReusableData ? result.data : null,
    error: sameResource ? result?.error || null : null,
    retry: () => setAttempt((value) => value + 1),
    refetch,
    applyData,
  }
}
