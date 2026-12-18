import { useCallback, useEffect, useRef, useState } from 'react'
import { requestApi } from './api/business.js'
import { useSession } from './session/context.js'

const EMPTY_COUNTERS = Object.freeze({
  unread_notifications: 0,
  pending_consultations: 0,
  active_records_count: 0,
  staff_assignment: null,
})

function normalizeCounters(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_COUNTERS
  const pendingRaw = typeof raw.pending_queue_count === 'number'
    ? raw.pending_queue_count
    : raw.pending_consultations
  return {
    unread_notifications: typeof raw.unread_notifications === 'number' && raw.unread_notifications > 0
      ? raw.unread_notifications
      : 0,
    pending_consultations: typeof pendingRaw === 'number' && pendingRaw > 0
      ? pendingRaw
      : 0,
    active_records_count: typeof raw.active_records_count === 'number' && raw.active_records_count > 0
      ? raw.active_records_count
      : 0,
    staff_assignment: raw.staff_assignment && typeof raw.staff_assignment === 'object'
      ? raw.staff_assignment
      : null,
  }
}

export function formatStaffAssignment(assignment) {
  if (!assignment || typeof assignment !== 'object') return ''
  const parts = [assignment.department_name, assignment.room_name].filter(Boolean)
  if (parts.length > 0) return parts.join(' · ')
  return assignment.branch_name || ''
}

export function dispatchCountersRefresh() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event('drmayday:counters-refresh'))
  }
}

export function useWorkspaceCounters(override = null, { enabled = true } = {}) {
  const { session, signOut } = useSession()
  const [counters, setCounters] = useState(EMPTY_COUNTERS)
  const lastFetchedRef = useRef(0)
  const token = session?.token
  const sessionId = session?.id

  const load = useCallback((force = false) => {
    if (override || !enabled || !token) return undefined
    const now = Date.now()
    if (!force && now - lastFetchedRef.current < 10000) return undefined
    lastFetchedRef.current = now
    const controller = new AbortController()
    requestApi('/workspace/counters', { token, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setCounters(normalizeCounters(data))
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.aborted) return
        if (err?.status === 401) signOut(sessionId)
      })
    return () => controller.abort()
  }, [override, enabled, token, sessionId, signOut])

  useEffect(() => {
    if (override || !enabled || !token) return undefined
    const cleanupInitial = load(true)
    const onFocus = () => { load(false) }
    const onRefresh = () => { load(true) }
    window.addEventListener('focus', onFocus)
    window.addEventListener('drmayday:counters-refresh', onRefresh)
    return () => {
      cleanupInitial?.()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('drmayday:counters-refresh', onRefresh)
    }
  }, [override, enabled, token, load])

  return override ? normalizeCounters(override) : counters
}
