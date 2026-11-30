import { useEffect, useRef, useState } from 'react'
import { requestApi } from './api/business.js'
import { useSession } from './session/context.js'
import { useMutationRecovery } from './use-mutation-recovery.js'

const DETERMINISTIC_PREWRITE_STATUSES = new Set([400, 401, 403, 404, 413, 415, 429])

export function shouldRequireReadback(status) {
  return !DETERMINISTIC_PREWRITE_STATUSES.has(status)
}

function hasConfirmedIdentifier(response) {
  return Boolean(
    response &&
    typeof response === 'object' &&
    Object.entries(response).some(([key, value]) => (key === 'id' || key.endsWith('_id')) && typeof value === 'string' && value.length > 0 && value.length <= 255),
  )
}

export function useMutation(path, method, onSaved, { recovery = null, kind = null, context = null, validateResponse = null } = {}) {
  const { session, signOut } = useSession()
  const fallbackRecovery = useMutationRecovery(path)
  const actualKind = kind || (method === 'POST' ? 'create' : 'update')
  const handle = recovery || fallbackRecovery.forKey(`${method}:${actualKind}`)
  const isLookup = actualKind === 'lookup'
  const activeFlight = useRef(null)
  const [pending, setPending] = useState(false)
  const [errorState, setErrorState] = useState({
    text: '',
    locked: false,
    generation: handle.generation,
    scopeKey: handle.scopeKey,
    formKey: handle.formKey,
  })
  const requiresReadback = !isLookup && Boolean(handle.locked)

  // Empty dependency array: only fire on real component unmount, never on prop/state updates.
  useEffect(() => () => {
    const current = activeFlight.current
    if (!current) return
    activeFlight.current = null
    if (!current.isLookup && current.writeToken) {
      current.handle.finishUncertain(current.writeToken)
    }
    current.controller.abort()
  }, [])

  async function save(data, overrideContext = undefined) {
    if (activeFlight.current || requiresReadback) return
    const snapshotContext = overrideContext !== undefined
      ? overrideContext
      : typeof context === 'function'
        ? context(data)
        : context ?? (actualKind === 'create' ? data : null)
    const writeToken = isLookup ? 'lookup' : handle.reserveWrite(snapshotContext)
    if (!writeToken) return
    const expectedSessionId = session?.id
    const requestToken = session?.token
    const controller = new AbortController()
    activeFlight.current = { controller, writeToken, handle, isLookup }
    setPending(true)
    setErrorState({
      text: '',
      locked: false,
      generation: handle.generation,
      scopeKey: handle.scopeKey,
      formKey: handle.formKey,
    })
    let committed = false
    try {
      const response = await requestApi(path, { method, token: requestToken, signal: controller.signal, data })
      if (controller.signal.aborted) return
      const valid = typeof validateResponse === 'function'
        ? validateResponse(response)
        : isLookup
          ? Boolean(response && typeof response === 'object')
          : hasConfirmedIdentifier(response)
      if (!valid) {
        throw new Error('Phản hồi chưa xác nhận mã bản ghi. Cần tải lại trước khi thao tác tiếp.')
      }
      committed = true
      activeFlight.current = null
      if (!isLookup) {
        handle.finishSaved(writeToken, { resetForm: actualKind === 'create' })
      }
      try {
        if (typeof onSaved === 'function') await onSaved(response)
      } catch {
        if (!isLookup) handle.markRefreshFailed()
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      activeFlight.current = null
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      const locksWrite = !isLookup && shouldRequireReadback(failure.status)
      if (!locksWrite) {
        if (!isLookup) handle.finishRejected(writeToken)
      } else if (failure.status === 409) {
        handle.finishConflict(writeToken)
      } else if (!committed) {
        handle.finishUncertain(writeToken)
      }
      setErrorState({
        text: failure.message,
        locked: locksWrite,
        generation: handle.generation,
        scopeKey: handle.scopeKey,
        formKey: handle.formKey,
      })
    } finally {
      if (!controller.signal.aborted) {
        activeFlight.current = null
        setPending(false)
      }
    }
  }

  const error = errorState.text &&
    errorState.scopeKey === handle.scopeKey &&
    errorState.formKey === handle.formKey &&
    errorState.generation === handle.generation &&
    (!errorState.locked || requiresReadback)
    ? errorState.text
    : ''

  return {
    save,
    pending: pending || (!isLookup && handle.inFlight),
    error,
    requiresReadback,
    recovery: handle,
    kind: actualKind,
  }
}
