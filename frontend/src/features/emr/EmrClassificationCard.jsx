import { useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useToast } from '../../shared/ui/toast-context.js'
import { useSession } from '../auth/context.js'

export function EmrClassificationCard({
  recordId,
  recordType = '',
  classifications = [],
  pendingClassifications = [],
  writable = false,
  compact = false,
  onConfirmed = null,
}) {
  const { session, signOut } = useSession()
  const { notify } = useToast()
  const [confirmingFormId, setConfirmingFormId] = useState('')

  const confirmedList = Array.isArray(classifications) ? classifications : []
  const pendingList = Array.isArray(pendingClassifications) ? pendingClassifications : []
  if (confirmedList.length === 0 && pendingList.length === 0) return null

  async function handleConfirm(formId) {
    if (!recordId || !formId || confirmingFormId || !session?.token) return
    setConfirmingFormId(String(formId))
    try {
      await requestApi(`/medical_records/${encodeURIComponent(recordId)}/confirm-classification`, {
        method: 'POST',
        token: session.token,
        data: { classification_form_id: String(formId) },
      })
      notify(`Đã chốt đối chiếu phân loại phiếu #${formId} vào hồ sơ #${recordId}.`, 'ok')
      onConfirmed?.()
    } catch (err) {
      if (err?.status === 401) signOut(session?.id)
      notify(err?.message || 'Không thể xác nhận phiếu phân loại.', 'error')
    } finally {
      setConfirmingFormId('')
    }
  }

  if (compact) {
    return (
      <div className="emr-cls-strip emr-screen-only" role="status" aria-label="Đối chiếu phân loại bệnh án">
        {pendingList.map((item) => (
          <span key={`p-${item.form_id}`} className="emr-cls-strip__item">
            <span className="emr-metric-pill emr-metric-pill--info">
              Phân loại #{item.form_id}: gợi ý {item.suggested_type || '—'}
            </span>
            {writable && (
              <button
                type="button"
                className="secondary emr-cls-strip__btn"
                disabled={confirmingFormId === String(item.form_id)}
                onClick={() => handleConfirm(item.form_id)}
              >
                {confirmingFormId === String(item.form_id) ? 'Đang chốt…' : '✓ Chốt phân loại'}
              </button>
            )}
          </span>
        ))}
        {confirmedList.map((row, idx) => {
          const id = row.ma_phieu ?? row.ma_phieu_phan_loai ?? idx
          const suggested = row.ket_qua_goi_y ?? row.goi_y_he_thong ?? '—'
          const doctorChoice = row.ket_qua_bac_si_chot ?? row.ket_qua_phan_loai ?? '—'
          const matched = typeof row.khop === 'boolean' ? row.khop : suggested === doctorChoice
          return (
            <span
              key={`c-${id}`}
              className={`emr-metric-pill ${matched ? 'emr-metric-pill--ok' : 'emr-metric-pill--warn'}`}
            >
              Phiếu #{id}: {doctorChoice} ({matched ? 'Khớp gợi ý' : 'BS hiệu chỉnh'})
            </span>
          )
        })}
      </div>
    )
  }

  return (
    <section className="emr-card emr-screen-only" aria-label="Đối chiếu phân loại bệnh án">
      <div className="emr-card__head">
        <div>
          <h2 className="emr-card__title">Đối chiếu &amp; Chốt phân loại sơ bộ</h2>
        </div>
      </div>

      {pendingList.length > 0 && (
        <div style={{ display: 'grid', gap: '0.5rem', marginBottom: confirmedList.length > 0 ? '0.7rem' : 0 }}>
          {pendingList.map((item) => (
            <div
              key={item.form_id}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                border: '1px solid var(--dm-border)',
                background: 'var(--dm-surface-subtle)',
              }}
            >
              <div style={{ fontSize: '0.84rem' }}>
                <strong>Phiếu chờ bác sĩ chốt #{item.form_id}</strong>
                {item.template_code ? ` (${item.template_code} · Quy tắc ${item.rule_version || '—'})` : ''}
                {' — '}
                Gợi ý hệ thống: <span className="emr-metric-pill emr-metric-pill--info">{item.suggested_type}</span>
                {recordType ? ` · Bệnh án hiện tại: ${recordType}` : ''}
              </div>
              {writable && (
                <button
                  type="button"
                  style={{ minHeight: '2rem', fontSize: '0.79rem' }}
                  disabled={confirmingFormId === String(item.form_id)}
                  onClick={() => handleConfirm(item.form_id)}
                >
                  {confirmingFormId === String(item.form_id) ? 'Đang chốt…' : '✓ Chốt phân loại chính thức'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {confirmedList.length > 0 && (
        <div style={{ display: 'grid', gap: '0.45rem' }}>
          {confirmedList.map((row) => (
            <div
              key={row.ma_phieu}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.5rem 0.75rem',
                borderRadius: '8px',
                border: '1px solid var(--dm-border)',
              }}
            >
              <span style={{ fontSize: '0.83rem' }}>
                <strong>Phiếu #{row.ma_phieu}</strong> ({row.ma_code_mau} · Quy tắc {row.phien_ban_quy_tac}) — Gợi ý:{' '}
                <strong>{row.ket_qua_goi_y}</strong> · Bác sĩ chốt: <strong>{row.ket_qua_bac_si_chot}</strong>
              </span>
              <span className={`emr-metric-pill ${row.khop ? 'emr-metric-pill--ok' : 'emr-metric-pill--warn'}`}>
                {row.khop ? '✓ Khớp gợi ý' : '⚠ Lệch gợi ý (BS hiệu chỉnh)'}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
