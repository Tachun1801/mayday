import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useRecoveryStore } from './recovery/context.js'
import { toOperationKey } from './recovery/store.js'

export function useMutationRecovery(scopeKey = 'default') {
  const store = useRecoveryStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const normalizedScope = String(scopeKey ?? 'default')

  const forKey = useCallback((formKey = 'default') => {
    const normalizedForm = String(formKey ?? 'default')
    const opKey = toOperationKey(normalizedScope, normalizedForm)
    const entry = snapshot.entries[opKey] || store.getEntry(normalizedScope, normalizedForm)
    const readback = entry.readback || { token: null, state: 'idle' }
    return {
      scopeKey: normalizedScope,
      formKey: normalizedForm,
      key: normalizedForm,
      generation: entry.generation || 0,
      inFlight: Boolean(entry.inFlight),
      lockMode: entry.lockMode || null,
      locked: entry.lockMode !== null,
      uncertain: entry.lockMode === 'uncertain',
      conflict: entry.lockMode === 'conflict',
      writeToken: entry.writeToken || null,
      readback,
      readbackToken: readback.token || null,
      readbackState: readback.state || 'idle',
      readbackPending: readback.state === 'pending',
      readbackDone: readback.state === 'verified',
      isReadbackCurrent: (token) => {
        const current = store.getEntry(normalizedScope, normalizedForm)
        return current.lockMode !== null && current.readback.state === 'pending' && current.readback.token === token
      },
      context: entry.context ?? null,
      notice: entry.notice || null,
      reserveWrite: (context = null) => store.reserveWrite(normalizedScope, normalizedForm, context),
      finishSaved: (writeToken, options) => store.finishSaved(normalizedScope, normalizedForm, writeToken, options),
      markRefreshFailed: () => store.markRefreshFailed(normalizedScope, normalizedForm),
      finishRejected: (writeToken) => store.finishRejected(normalizedScope, normalizedForm, writeToken),
      finishConflict: (writeToken) => store.finishConflict(normalizedScope, normalizedForm, writeToken),
      finishUncertain: (writeToken, extraContext) => store.finishUncertain(normalizedScope, normalizedForm, writeToken, extraContext),
      beginReadback: (controller) => store.beginReadback(normalizedScope, normalizedForm, controller),
      reportReadback: (token, outcome) => store.reportReadback(normalizedScope, normalizedForm, token, outcome),
      completeConflict: (token) => store.completeConflict(normalizedScope, normalizedForm, token),
      confirmSaved: (token, options) => store.confirmSaved(normalizedScope, normalizedForm, token, options),
      invalidateEvidence: (token) => store.invalidateEvidence(normalizedScope, normalizedForm, token),
    }
  }, [normalizedScope, snapshot, store])

  const listUnresolved = useCallback(() => store.listUnresolved(normalizedScope), [normalizedScope, store])

  return useMemo(() => ({
    ...forKey('default'),
    forKey,
    listUnresolved,
    store,
  }), [forKey, listUnresolved, store])
}
