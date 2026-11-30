const FORBIDDEN_CONTEXT_KEYS = new Set(['password', 'old_password', 'new_password', 'confirm', 'token', 'password_hash'])

function sanitizeContext(value, depth = 0) {
  if (value === null || value === undefined) return null
  if (depth > 3) return null
  if (typeof value === 'string') return value.slice(0, 500)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeContext(item, depth + 1))
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value)
    if (proto !== Object.prototype && proto !== null) return null
    const clean = {}
    for (const [key, item] of Object.entries(value)) {
      if (FORBIDDEN_CONTEXT_KEYS.has(key)) continue
      clean[key] = sanitizeContext(item, depth + 1)
    }
    return Object.freeze(clean)
  }
  return null
}

export function toOperationKey(scopeKey = 'default', formKey = 'default') {
  return JSON.stringify([String(scopeKey ?? 'default'), String(formKey ?? 'default')])
}

function defaultEntry(scopeKey = 'default', formKey = 'default') {
  return Object.freeze({
    scopeKey: String(scopeKey ?? 'default'),
    formKey: String(formKey ?? 'default'),
    generation: 0,
    inFlight: false,
    lockMode: null,
    writeToken: null,
    readback: Object.freeze({ token: null, state: 'idle' }),
    context: null,
    notice: null,
  })
}

let nonceSequence = 0

export function createRecoveryStore({ accountId = 'anonymous', sessionNonce = null } = {}) {
  const nonce = sessionNonce ? String(sessionNonce) : `s${++nonceSequence}`
  const entries = new Map()
  const controllers = new Map()
  const subscribers = new Set()
  let counter = 0
  let disposed = false
  let snapshot = Object.freeze({
    accountId: String(accountId ?? 'anonymous'),
    sessionNonce: nonce,
    disposed: false,
    entries: Object.freeze({}),
  })

  function rebuildSnapshot() {
    const mapObj = {}
    for (const [opKey, value] of entries.entries()) {
      mapObj[opKey] = value
    }
    snapshot = Object.freeze({
      accountId: String(accountId ?? 'anonymous'),
      sessionNonce: nonce,
      disposed,
      entries: Object.freeze(mapObj),
    })
    for (const listener of [...subscribers]) {
      listener()
    }
  }

  function readEntry(scopeKey, formKey) {
    const opKey = toOperationKey(scopeKey, formKey)
    return entries.get(opKey) || defaultEntry(scopeKey, formKey)
  }

  function writeEntry(scopeKey, formKey, patch) {
    const opKey = toOperationKey(scopeKey, formKey)
    const current = readEntry(scopeKey, formKey)
    const nextReadback = patch.readback
      ? Object.freeze({ token: patch.readback.token ?? null, state: patch.readback.state ?? 'idle' })
      : current.readback
    const next = Object.freeze({
      ...current,
      ...patch,
      scopeKey: current.scopeKey,
      formKey: current.formKey,
      readback: nextReadback,
    })
    entries.set(opKey, next)
    rebuildSnapshot()
    return next
  }

  function cancelController(opKey) {
    const controller = controllers.get(opKey)
    if (controller) {
      controllers.delete(opKey)
      controller.abort()
    }
  }

  return {
    getSnapshot() {
      return snapshot
    },
    subscribe(listener) {
      if (disposed || typeof listener !== 'function') return () => {}
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
      }
    },
    getEntry(scopeKey = 'default', formKey = 'default') {
      return readEntry(scopeKey, formKey)
    },
    reserveWrite(scopeKey = 'default', formKey = 'default', context = null) {
      if (disposed) return null
      const current = readEntry(scopeKey, formKey)
      if (current.inFlight || current.lockMode !== null) return null
      const opKey = toOperationKey(scopeKey, formKey)
      const token = `${nonce}:${opKey}:g${current.generation}:w${++counter}`
      writeEntry(scopeKey, formKey, {
        inFlight: true,
        writeToken: token,
        context: sanitizeContext(context),
        notice: null,
      })
      return token
    },
    finishSaved(scopeKey = 'default', formKey = 'default', writeToken, { resetForm = false } = {}) {
      if (disposed || !writeToken) return false
      const current = readEntry(scopeKey, formKey)
      if (!current.inFlight || current.writeToken !== writeToken) return false
      cancelController(toOperationKey(scopeKey, formKey))
      writeEntry(scopeKey, formKey, {
        generation: resetForm ? current.generation + 1 : current.generation,
        inFlight: false,
        lockMode: null,
        writeToken: null,
        readback: { token: null, state: 'idle' },
        context: null,
        notice: 'saved',
      })
      return true
    },
    markRefreshFailed(scopeKey = 'default', formKey = 'default') {
      if (disposed) return false
      const current = readEntry(scopeKey, formKey)
      if (current.inFlight || current.lockMode !== null || current.notice !== 'saved') return false
      writeEntry(scopeKey, formKey, { notice: 'refresh_failed' })
      return true
    },
    finishRejected(scopeKey = 'default', formKey = 'default', writeToken) {
      if (disposed || !writeToken) return false
      const current = readEntry(scopeKey, formKey)
      if (!current.inFlight || current.writeToken !== writeToken) return false
      writeEntry(scopeKey, formKey, {
        inFlight: false,
        writeToken: null,
        notice: null,
      })
      return true
    },
    finishConflict(scopeKey = 'default', formKey = 'default', writeToken) {
      if (disposed || !writeToken) return false
      const current = readEntry(scopeKey, formKey)
      if (!current.inFlight || current.writeToken !== writeToken) return false
      cancelController(toOperationKey(scopeKey, formKey))
      writeEntry(scopeKey, formKey, {
        inFlight: false,
        writeToken: null,
        lockMode: 'conflict',
        readback: { token: null, state: 'idle' },
        notice: null,
      })
      return true
    },
    finishUncertain(scopeKey = 'default', formKey = 'default', writeToken, extraContext = undefined) {
      if (disposed || !writeToken) return false
      const current = readEntry(scopeKey, formKey)
      if (!current.inFlight || current.writeToken !== writeToken) return false
      cancelController(toOperationKey(scopeKey, formKey))
      writeEntry(scopeKey, formKey, {
        inFlight: false,
        writeToken: null,
        lockMode: 'uncertain',
        readback: { token: null, state: 'idle' },
        context: extraContext !== undefined ? sanitizeContext(extraContext) : current.context,
        notice: null,
      })
      return true
    },
    beginReadback(scopeKey = 'default', formKey = 'default', controller = null) {
      if (disposed) return null
      const current = readEntry(scopeKey, formKey)
      if (!current.lockMode || current.readback.state === 'pending') return null
      const opKey = toOperationKey(scopeKey, formKey)
      cancelController(opKey)
      const token = `${nonce}:${opKey}:g${current.generation}:r${++counter}`
      if (controller) controllers.set(opKey, controller)
      writeEntry(scopeKey, formKey, {
        readback: { token, state: 'pending' },
      })
      return token
    },
    reportReadback(scopeKey = 'default', formKey = 'default', token, outcome) {
      if (disposed || !token) return false
      const current = readEntry(scopeKey, formKey)
      if (!current.lockMode || current.readback.state !== 'pending' || current.readback.token !== token) return false
      controllers.delete(toOperationKey(scopeKey, formKey))
      if (outcome === 'success') {
        writeEntry(scopeKey, formKey, { readback: { token, state: 'verified' } })
        return true
      }
      if (outcome === 'error' || outcome === 'aborted') {
        writeEntry(scopeKey, formKey, {
          readback: { token: null, state: outcome === 'error' ? 'failed' : 'aborted' },
        })
        return true
      }
      return false
    },
    completeConflict(scopeKey = 'default', formKey = 'default', token) {
      if (disposed || !token) return false
      const current = readEntry(scopeKey, formKey)
      if (current.lockMode !== 'conflict' || current.readback.state !== 'verified' || current.readback.token !== token) {
        return false
      }
      cancelController(toOperationKey(scopeKey, formKey))
      writeEntry(scopeKey, formKey, {
        lockMode: null,
        readback: { token: null, state: 'idle' },
        context: null,
        notice: null,
      })
      return true
    },
    confirmSaved(scopeKey = 'default', formKey = 'default', token, { resetForm = true } = {}) {
      if (disposed || !token) return false
      const current = readEntry(scopeKey, formKey)
      if (current.lockMode !== 'uncertain' || current.readback.state !== 'verified' || current.readback.token !== token) {
        return false
      }
      cancelController(toOperationKey(scopeKey, formKey))
      writeEntry(scopeKey, formKey, {
        generation: resetForm ? current.generation + 1 : current.generation,
        lockMode: null,
        readback: { token: null, state: 'idle' },
        context: null,
        notice: null,
      })
      return true
    },
    invalidateEvidence(scopeKey = 'default', formKey = 'default', token = null) {
      if (disposed) return false
      const current = readEntry(scopeKey, formKey)
      if (!current.lockMode) return false
      if (token && current.readback.token && current.readback.token !== token) return false
      const opKey = toOperationKey(scopeKey, formKey)
      cancelController(opKey)
      if (current.readback.state === 'idle') return false
      writeEntry(scopeKey, formKey, {
        readback: { token: null, state: current.readback.state === 'pending' ? 'aborted' : 'idle' },
      })
      return true
    },
    listUnresolved(scopeKey) {
      if (disposed) return []
      const targetScope = String(scopeKey ?? 'default')
      const items = []
      for (const value of entries.values()) {
        if (value.scopeKey === targetScope && (value.inFlight || value.lockMode !== null)) {
          items.push(value)
        }
      }
      return items
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const controller of controllers.values()) {
        controller.abort()
      }
      controllers.clear()
      entries.clear()
      snapshot = Object.freeze({
        accountId: String(accountId ?? 'anonymous'),
        sessionNonce: nonce,
        disposed: true,
        entries: Object.freeze({}),
      })
      for (const listener of [...subscribers]) {
        listener()
      }
      subscribers.clear()
    },
  }
}
