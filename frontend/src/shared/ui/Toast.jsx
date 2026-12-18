import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ToastContext } from './toast-context.js'

let toastSeq = 0

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const timersRef = useRef(new Map())

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const notify = useCallback((message, tone = 'info', durationMs = 3400) => {
    if (!message) return null
    toastSeq += 1
    const id = `toast-${toastSeq}`
    setItems((prev) => [...prev.slice(-3), { id, message: String(message), tone }])
    if (durationMs > 0 && typeof setTimeout === 'function') {
      const timer = setTimeout(() => dismiss(id), durationMs)
      timersRef.current.set(id, timer)
    }
    return id
  }, [dismiss])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {items.length > 0 && (
        <div className="dm-toast-viewport" role="region" aria-label="Thông báo thao tác" aria-live="polite">
          {items.map((item) => (
            <div key={item.id} className={`dm-toast dm-toast--${item.tone}`} role="status">
              <span className="dm-toast__dot" aria-hidden="true" />
              <span className="dm-toast__text">{item.message}</span>
              <button
                type="button"
                className="dm-toast__close"
                aria-label="Đóng thông báo"
                onClick={() => dismiss(item.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  )
}
