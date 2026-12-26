import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { requestApi } from '../api/business.js'
import { useSession } from '../session/context.js'
import { canAccessEmr, canAccessQueue, canActAsTreatingDoctor, hasAllowedAction, isAdminRole } from '../../features/auth/session.js'
import { AppIcon } from './icons.jsx'
import { RecordStatusBadge, RecordTypeBadge } from './StatusBadge.jsx'

export function QuickSearchModal({ open, onClose, initialResults = null }) {
  const { session } = useSession()
  const inputId = useId()
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState(initialResults || { patients: [], records: [] })

  const user = session?.user
  const canPatients = hasAllowedAction(user, 'patients.read')
  const canRecords = hasAllowedAction(user, 'records.read')

  useEffect(() => {
    if (!open) return undefined
    const timer = setTimeout(() => inputRef.current?.focus(), 20)
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose?.()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open || initialResults) return undefined
    const trimmed = query.trim()
    if (trimmed.length < 2) return undefined
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true)
      setError('')
      requestApi(`/workspace/search?q=${encodeURIComponent(trimmed)}`, {
        token: session?.token,
        signal: controller.signal,
      })
        .then((data) => {
          if (!controller.signal.aborted) {
            setResults({
              patients: Array.isArray(data?.patients) ? data.patients : [],
              records: Array.isArray(data?.records) ? data.records : [],
            })
            setLoading(false)
          }
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.aborted) return
          setError(err?.message || 'Không thể tìm kiếm lúc này.')
          setLoading(false)
        })
    }, 220)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, query, session?.token, initialResults])

  if (!open) return null

  const patients = Array.isArray(results?.patients) ? results.patients : []
  const records = Array.isArray(results?.records) ? results.records : []
  const assignedRecords = records.filter((rec) => !(rec.has_visit === false || rec.worklist_state === 'pending'))
  const pendingRecords = records.filter((rec) => rec.has_visit === false || rec.worklist_state === 'pending')
  const hasAny = patients.length > 0 || records.length > 0

  return (
    <div
      className="dm-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div
        className="dm-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Tìm kiếm nhanh bệnh nhân và hồ sơ"
      >
        <div className="dm-modal-header">
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <AppIcon name="search" size={18} />
            Tìm nhanh hồ sơ &amp; bệnh nhân đang phụ trách
          </strong>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <button type="button" className="secondary" onClick={onClose}>Đóng</button>
          </div>
        </div>

        <label htmlFor={inputId} className="emr-field">
          <span className="emr-field__label">Nhập họ tên, số điện thoại, mã hồ sơ, mã HIS hoặc số thẻ BHYT</span>
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => {
              const next = event.target.value
              setQuery(next)
              if (!initialResults && next.trim().length < 2) {
                setResults({ patients: [], records: [] })
                setLoading(false)
                setError('')
              } else if (!initialResults) {
                setLoading(true)
                setError('')
              }
            }}
            placeholder="Ví dụ: Nguyễn Thị Hoa, 0988..., #21, HIS..."
            autoComplete="off"
          />
        </label>

        {loading && <p role="status" style={{ marginTop: '0.65rem' }}>Đang tìm kiếm…</p>}
        {error && <p role="alert" style={{ marginTop: '0.65rem' }}>{error}</p>}
        {!loading && !error && !initialResults && query.trim().length > 0 && query.trim().length < 2 && (
          <p style={{ marginTop: '0.65rem', fontSize: '0.84rem', color: 'var(--dm-text-muted)' }}>
            Nhập ít nhất 2 ký tự để bắt đầu tìm kiếm.
          </p>
        )}
        {!loading && !error && !initialResults && query.trim().length >= 2 && !hasAny && (
          <p role="status" style={{ marginTop: '0.65rem', fontSize: '0.85rem' }}>
            Không tìm thấy bệnh nhân hoặc hồ sơ được phân công khớp với từ khóa.
          </p>
        )}

        {assignedRecords.length > 0 && canRecords && (
          <div style={{ marginTop: '0.85rem' }}>
            <span className="nav-group-title">Hồ sơ bệnh án được phân công ({assignedRecords.length})</span>
            <ul className="dm-modal-results">
              {assignedRecords.map((rec) => {
                const recordStatus = rec.trang_thai ?? rec.status
                return (
                  <li key={`rec-${rec.record_id}`} className="dm-modal-result-item">
                    <div>
                      <strong>Hồ sơ #{rec.record_id} · {rec.full_name}</strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.25rem' }}>
                        <RecordTypeBadge type={rec.loai_benh_an} />
                        <RecordStatusBadge status={recordStatus} />
                        {rec.phone && <span className="badge badge-neutral tabular-nums">{rec.phone}</span>}
                      </div>
                    </div>
                    <div className="dm-modal-result-actions">
                      {canAccessEmr(user) ? (
                        <Link className="button-link" to={`/emr/${encodeURIComponent(rec.record_id)}`} onClick={onClose}>
                          Mở Bàn khám EMR
                        </Link>
                      ) : (
                        <Link className="secondary button-link" to={`/medical-records/${encodeURIComponent(rec.record_id)}`} onClick={onClose}>
                          Chi tiết hồ sơ
                        </Link>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {pendingRecords.length > 0 && canRecords && (
          <div style={{ marginTop: '0.85rem' }}>
            <span className="nav-group-title">Hồ sơ chờ tiếp nhận ({pendingRecords.length})</span>
            <ul className="dm-modal-results">
              {pendingRecords.map((rec) => {
                const recordStatus = rec.trang_thai ?? rec.status
                return (
                  <li key={`rec-pending-${rec.record_id}`} className="dm-modal-result-item">
                    <div>
                      <strong>Hồ sơ #{rec.record_id} · {rec.full_name}</strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.25rem' }}>
                        <RecordTypeBadge type={rec.loai_benh_an} />
                        <RecordStatusBadge status={recordStatus} />
                        {rec.phone && <span className="badge badge-neutral tabular-nums">{rec.phone}</span>}
                      </div>
                    </div>
                    <div className="dm-modal-result-actions">
                      {canAccessQueue(user) ? (
                        <Link className="button-link" to="/consultations/queue" onClick={onClose}>
                          Hàng đợi chờ nhận
                        </Link>
                      ) : (
                        <Link className="secondary button-link" to={`/medical-records/${encodeURIComponent(rec.record_id)}`} onClick={onClose}>
                          Chi tiết hồ sơ
                        </Link>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {patients.length > 0 && canPatients && (
          <div style={{ marginTop: '0.85rem' }}>
            <span className="nav-group-title">Bệnh nhân ({patients.length})</span>
            <ul className="dm-modal-results">
              {patients.map((pat) => (
                <li key={`pat-${pat.patient_id}`} className="dm-modal-result-item">
                  <div>
                    <strong>{pat.full_name}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--dm-text-muted)' }}>
                      Mã BN #{pat.patient_id}
                      {pat.phone ? ` · SĐT ${pat.phone}` : ''}
                      {(pat.ma_his ?? pat.his_code) ? ` · HIS ${pat.ma_his ?? pat.his_code}` : ''}
                    </div>
                  </div>
                  <div className="dm-modal-result-actions">
                    <Link className="secondary button-link" to={`/patients/${encodeURIComponent(pat.patient_id)}`} onClick={onClose}>
                      Hồ sơ bệnh nhân
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {canPatients && !isAdminRole(user) && (
          <div style={{ marginTop: '0.9rem', paddingTop: '0.7rem', borderTop: '1px solid var(--dm-border)', fontSize: '0.82rem' }}>
            <Link to="/patients" onClick={onClose}>
              {canActAsTreatingDoctor(user)
                ? 'Tra cứu toàn viện & tiếp nhận bệnh nhân mới tại danh mục Bệnh nhân →'
                : 'Tra cứu danh mục Bệnh nhân →'}
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
