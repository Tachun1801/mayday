let unauthorizedHandler = null

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null
}

export function clearUnauthorizedHandler(handler) {
  if (!handler || unauthorizedHandler === handler) {
    unauthorizedHandler = null
  }
}

export function handleUnauthorized(failedToken, options = {}) {
  if (typeof unauthorizedHandler !== 'function') return Promise.resolve(null)
  return unauthorizedHandler(failedToken, options)
}
