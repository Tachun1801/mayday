import { Fragment, useCallback, useEffect, useId, useState } from 'react'
import { ACUTE_DIAGNOSIS_ITEMS, ACUTE_DIAGNOSIS_KEYS } from '../../shared/ui/clinical-labels.js'
import { buildIsoInterval, parseIsoInterval } from '../../shared/ui/format-value.js'
import { ChipRadioGroup, EmrCard, LabNumberField } from './EmrControls.jsx'
import { computeEmrProgress, computeLiveAcuteRatios, computePendingLabColumnBadges, generateClinicalSummary } from './emr-state.js'

const INTERVAL_UNIT_OPTIONS = [
  ['minutes', 'Phút'],
  ['hours', 'Giờ'],
  ['days', 'Ngày'],
  ['weeks', 'Tuần'],
  ['months', 'Tháng'],
  ['years', 'Năm'],
]

function CapIntervalField({ id, label, value, disabled, onChange }) {
  const [unitOverride, setUnitOverride] = useState(null)
  const parsed = parseIsoInterval(value, unitOverride)
  const activeUnit = parsed.amount ? parsed.unit : (unitOverride || parsed.unit || 'hours')

  if (parsed.complex) {
    return (
      <div className="emr-field">
        <span className="emr-field__label">{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <input id={id} type="text" value={parsed.raw} readOnly disabled={disabled} />
          {!disabled && (
            <button type="button" className="secondary" style={{ whiteSpace: 'nowrap' }} onClick={() => onChange('')}>
              Nhập lại
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="emr-field">
      <label htmlFor={id} className="emr-field__label">{label}</label>
      <div style={{ display: 'flex', gap: '0.35rem' }}>
        <input
          id={id}
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          disabled={disabled}
          value={parsed.amount}
          placeholder="VD: 2"
          onChange={(e) => {
            const nextAmount = e.target.value
            setUnitOverride(activeUnit)
            onChange(buildIsoInterval(nextAmount, activeUnit))
          }}
        />
        <select
          aria-label={`Đơn vị ${label}`}
          disabled={disabled}
          value={activeUnit}
          style={{ width: 'auto', minWidth: '5.5rem' }}
          onChange={(e) => {
            const nextUnit = e.target.value
            setUnitOverride(nextUnit)
            if (parsed.amount) onChange(buildIsoInterval(parsed.amount, nextUnit))
          }}
        >
          {INTERVAL_UNIT_OPTIONS.map(([uVal, uLabel]) => (
            <option key={uVal} value={uVal}>{uLabel}</option>
          ))}
        </select>
      </div>
    </div>
  )
}

const CAP_STEPS = [
  ['1', 'Sàng lọc phản vệ & Cơ quan'],
  ['2', 'Yếu tố nghi ngờ khởi phát'],
  ['3', 'Ổ nhiễm trùng cấp'],
  ['4', 'Sinh hiệu & Tổn thương cấp'],
  ['5', 'Xét nghiệm cấp & NLR/PLR'],
  ['6', 'Chẩn đoán & Xử trí'],
]

const CAP_STEP_GROUPS = {
  1: 'Sàng lọc & Khởi phát',
  4: 'Khám & Xử trí',
}

export function EmrCapSteps({
  draft,
  snapshot = null,
  canEditRecord = false,
  canEditVisit = false,
  activeStep: controlledStep = undefined,
  onStepChange = null,
  showAllSteps: controlledShowAll = undefined,
  onShowAllChange = null,
  hideInlineStepNav = false,
  progress: externalProgress = null,
  onChange,
}) {
  const uid = useId()
  const [internalStep, setInternalStep] = useState('1')
  const [internalShowAll, setInternalShowAll] = useState(Boolean(controlledShowAll))
  const step = controlledStep !== undefined ? controlledStep : internalStep
  const showAll = controlledShowAll !== undefined ? controlledShowAll : internalShowAll
  const selectStep = useCallback((nextVal) => {
    if (controlledStep === undefined) setInternalStep(nextVal)
    onStepChange?.(nextVal)
  }, [controlledStep, onStepChange])
  const updateShowAll = useCallback((nextOrFn) => {
    const nextVal = typeof nextOrFn === 'function' ? nextOrFn(showAll) : nextOrFn
    if (controlledShowAll === undefined) setInternalShowAll(nextVal)
    onShowAllChange?.(nextVal)
  }, [controlledShowAll, showAll, onShowAllChange])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!event.altKey) return
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      updateShowAll(false)
      const idx = CAP_STEPS.findIndex(([k]) => k === step)
      const nextIdx = idx === -1
        ? 0
        : (event.key === 'ArrowRight'
          ? Math.min(CAP_STEPS.length - 1, idx + 1)
          : Math.max(0, idx - 1))
      selectStep(CAP_STEPS[nextIdx][0])
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [step, selectStep, updateShowAll])
  const visible = (k) => showAll || step === k
  const progress = externalProgress || computeEmrProgress(draft)
  const stepStats = progress?.clinical?.steps || {}
  const clinicalFilled = progress?.clinical?.filled || 0
  const clinicalTotal = progress?.clinical?.total || 0
  const clinicalPercent = progress?.clinical?.percent || 0
  const { badgeByColumn: labOrderBadges, hasPendingOrders: hasPendingLabOrders } = computePendingLabColumnBadges(
    snapshot?.lab_requests,
    snapshot?.lab_catalog,
  )

  const setRecCommon = (field, val) => onChange((prev) => ({
    ...prev,
    record: { ...prev.record, common: { ...prev.record.common, [field]: val } },
  }))
  const setRecDetail = (field, val) => onChange((prev) => ({
    ...prev,
    record: { ...prev.record, detail: { ...prev.record.detail, [field]: val } },
  }))
  const setVisCommon = (field, val) => onChange((prev) => ({
    ...prev,
    visit: { ...prev.visit, common: { ...prev.visit.common, [field]: val } },
  }))
  const setVisDetail = (field, val) => onChange((prev) => ({
    ...prev,
    visit: { ...prev.visit, detail: { ...prev.visit.detail, [field]: val } },
  }))
  const setInfection = (field, val) => onChange((prev) => ({
    ...prev,
    history: {
      ...prev.history,
      infections: { ...prev.history.infections, [field]: val },
    },
  }))
  const setVitals = (field, val) => onChange((prev) => ({
    ...prev,
    vitals: { ...prev.vitals, [field]: val },
  }))
  const setAcuteLesion = (field, val) => onChange((prev) => ({
    ...prev,
    acuteLesion: { ...prev.acuteLesion, [field]: val },
  }))
  const setLabCommon = (field, val) => onChange((prev) => ({
    ...prev,
    labResult: { ...prev.labResult, result: { ...prev.labResult.result, [field]: val } },
  }))
  const setLabDetail = (field, val) => onChange((prev) => ({
    ...prev,
    labResult: { ...prev.labResult, detail: { ...prev.labResult.detail, [field]: val } },
  }))

  const hasAnaphylaxisAlert = Boolean(
    draft?.record?.detail?.cd_soc_phan_ve
    || draft?.record?.detail?.cd_phan_ve
    || String(draft?.visit?.detail?.trieu_chung_ho_hap || '').trim()
    || String(draft?.visit?.detail?.trieu_chung_tuan_hoan || '').trim(),
  )

  return (
    <div className="emr-steps-layout">
      <div className="emr-stepper" role="navigation" aria-label="Tiến độ các bước bệnh án mề đay cấp tính">
        <div className="emr-stepbar">
          <div className="emr-stepbar__meta tabular-nums">
            <span>Đã nhập {clinicalFilled}/{clinicalTotal} mục</span>
            <strong>{clinicalPercent}%</strong>
          </div>
          <div className="emr-stepbar__track" aria-hidden="true">
            <div className="emr-stepbar__fill" style={{ width: `${clinicalPercent}%` }} />
          </div>
        </div>
        {CAP_STEPS.map(([k, label]) => {
          const groupLabel = CAP_STEP_GROUPS[k]
          const stat = stepStats[k]
          const dotClass = stat?.complete ? 'emr-step-dot--full' : (stat?.filled > 0 ? 'emr-step-dot--part' : '')
          return (
            <Fragment key={k}>
              {groupLabel && <div className="emr-stepper__group">{groupLabel}</div>}
              <button
                type="button"
                className={`emr-step-pill ${!showAll && step === k ? 'emr-step-pill--active' : ''}`}
                onClick={() => {
                  updateShowAll(false)
                  selectStep(k)
                }}
              >
                <span className={`emr-step-dot ${dotClass}`} aria-hidden="true" />
                <span className="emr-step-num">{k}</span>
                <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
                {stat && stat.total > 0 && (
                  <span className="emr-step-count tabular-nums">{stat.filled}/{stat.total}</span>
                )}
              </button>
            </Fragment>
          )
        })}
        <button
          type="button"
          className="secondary emr-stepper__toggle"
          onClick={() => updateShowAll((v) => !v)}
        >
          {showAll ? 'Xem từng bước' : 'Mở toàn bộ 6 bước'}
        </button>
      </div>

      <div className="emr-steps-content">
      {hasAnaphylaxisAlert && (
        <div className="emr-alert emr-alert--danger" role="alert">
          <strong>🚨 CẢNH BÁO PHẢN VỆ / TỔN THƯƠNG ĐA CƠ QUAN:</strong> Ghi nhận dấu hiệu hô hấp / tuần hoàn hoặc chẩn đoán phản vệ — ưu tiên đánh giá ABC, Adrenaline tiêm bắp theo phác đồ Bộ Y tế và theo dõi sát tối thiểu 24 giờ.
        </div>
      )}

      {visible('1') && (
        <EmrCard number="1" title="Triệu chứng cấp tính theo hệ cơ quan" filledCount={stepStats['1']?.filled} totalCount={stepStats['1']?.total}>
          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-2">
              <label htmlFor={`${uid}-da`} className="emr-field">
                <span className="emr-field__label">Triệu chứng da – niêm mạc</span>
                <input id={`${uid}-da`} value={draft.visit.detail.trieu_chung_da || ''} onChange={(e) => setVisDetail('trieu_chung_da', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-hh`} className="emr-field">
                <span className="emr-field__label">Triệu chứng hô hấp (khó thở, khò khè, khàn tiếng…)</span>
                <input id={`${uid}-hh`} value={draft.visit.detail.trieu_chung_ho_hap || ''} onChange={(e) => setVisDetail('trieu_chung_ho_hap', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-th`} className="emr-field">
                <span className="emr-field__label">Triệu chứng tuần hoàn (choáng, tụt HA, mạch nhanh…)</span>
                <input id={`${uid}-th`} value={draft.visit.detail.trieu_chung_tuan_hoan || ''} onChange={(e) => setVisDetail('trieu_chung_tuan_hoan', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-tieuhoa`} className="emr-field">
                <span className="emr-field__label">Triệu chứng tiêu hóa (đau bụng quặn, nôn…)</span>
                <input id={`${uid}-tieuhoa`} value={draft.visit.detail.trieu_chung_tieu_hoa || ''} onChange={(e) => setVisDetail('trieu_chung_tieu_hoa', e.target.value)} />
              </label>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('2') && (
        <EmrCard number="2" title="Khai thác yếu tố nghi ngờ khởi phát đợt cấp" filledCount={stepStats['2']?.filled} totalCount={stepStats['2']?.total}>
          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
            <div className="emr-grid-3">
              <div className="emr-field">
                <span className="emr-field__label">Có nghi ngờ yếu tố khởi phát đợt này</span>
                <ChipRadioGroup
                  ariaLabel="Có nghi ngờ đợt này"
                  disabled={!canEditRecord}
                  value={draft.record.detail.co_nghi_ngo_dot_nay}
                  onChange={(val) => setRecDetail('co_nghi_ngo_dot_nay', val)}
                  options={[{ value: true, label: 'Có nghi ngờ' }, { value: false, label: 'Chưa rõ' }]}
                />
              </div>
              <label htmlFor={`${uid}-nhom-yt`} className="emr-field">
                <span className="emr-field__label">Nhóm yếu tố nghi ngờ</span>
                <input id={`${uid}-nhom-yt`} value={draft.record.detail.nhom_yeu_to_nghi_ngo || ''} onChange={(e) => setRecDetail('nhom_yeu_to_nghi_ngo', e.target.value)} placeholder="Thuốc / Thức ăn / Nhiễm trùng / Côn trùng…" />
              </label>
              {draft.record.detail.co_nghi_ngo_dot_nay === true && (
                <label htmlFor={`${uid}-ten-yt`} className="emr-field">
                  <span className="emr-field__label">Tên dị nguyên / thuốc cụ thể</span>
                  <input id={`${uid}-ten-yt`} value={draft.record.detail.ten_yeu_to_nghi_ngo || ''} onChange={(e) => setRecDetail('ten_yeu_to_nghi_ngo', e.target.value)} />
                </label>
              )}
              <CapIntervalField
                id={`${uid}-tg-tx-kp`}
                label="Thời gian từ tiếp xúc đến khởi phát"
                value={draft.record.detail.thoi_gian_tiep_xuc_den_khoi_phat || ''}
                disabled={!canEditRecord}
                onChange={(val) => setRecDetail('thoi_gian_tiep_xuc_den_khoi_phat', val)}
              />
              <CapIntervalField
                id={`${uid}-tg-kd-tb`}
                label="Thời gian kéo dài trung bình tổn thương"
                value={draft.record.detail.thoi_gian_keo_dai_tb || ''}
                disabled={!canEditRecord}
                onChange={(val) => setRecDetail('thoi_gian_keo_dai_tb', val)}
              />
              <CapIntervalField
                id={`${uid}-dot-gn-cach`}
                label="Cách đợt gần nhất"
                value={draft.record.detail.dot_gan_nhat_cach || ''}
                disabled={!canEditRecord}
                onChange={(val) => setRecDetail('dot_gan_nhat_cach', val)}
              />
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('3') && (
        <EmrCard number="3" title="Sàng lọc ổ nhiễm trùng cấp tính đi kèm" filledCount={stepStats['3']?.filled} totalCount={stepStats['3']?.total}>
          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
            <div className="emr-chip-group">
              {[
                ['ho_hap_ho', 'Ho'],
                ['ho_hap_dau_hong', 'Đau họng'],
                ['ho_hap_hat_hoi', 'Hắt hơi'],
                ['ho_hap_so_mui', 'Sổ mũi'],
                ['tiet_nieu_tieu_rat', 'Tiểu rát'],
                ['tiet_nieu_tieu_buot', 'Tiểu buốt'],
                ['da_mun', 'Mụn mủ da'],
                ['da_nhot', 'Nhọt da'],
              ].map(([k, label]) => {
                const active = draft.history.infections[k] === true
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={active}
                    className={`emr-chip emr-chip--check ${active ? 'emr-chip--selected' : ''}`}
                    onClick={() => setInfection(k, !active)}
                  >
                    <span className="emr-chip__indicator emr-chip__indicator--check" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('4') && (
        <EmrCard number="4" title="Sinh hiệu & Đặc điểm tổn thương da cấp tính" filledCount={stepStats['4']?.filled} totalCount={stepStats['4']?.total}>
          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-4" style={{ marginBottom: '0.8rem' }}>
              <label htmlFor={`${uid}-c-mach`} className="emr-field">
                <span className="emr-field__label">Mạch (lần/phút)</span>
                <input id={`${uid}-c-mach`} inputMode="decimal" value={draft.vitals.mach || ''} onChange={(e) => setVitals('mach', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-c-sbp`} className="emr-field">
                <span className="emr-field__label">HA tâm thu (mmHg)</span>
                <input id={`${uid}-c-sbp`} inputMode="decimal" value={draft.vitals.huyet_ap_tam_thu || ''} onChange={(e) => setVitals('huyet_ap_tam_thu', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-c-dbp`} className="emr-field">
                <span className="emr-field__label">HA tâm trương (mmHg)</span>
                <input id={`${uid}-c-dbp`} inputMode="decimal" value={draft.vitals.huyet_ap_tam_truong || ''} onChange={(e) => setVitals('huyet_ap_tam_truong', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-c-spo2`} className="emr-field">
                <span className="emr-field__label">SpO2 (%)</span>
                <input id={`${uid}-c-spo2`} inputMode="decimal" value={draft.vitals.spo2 || ''} onChange={(e) => setVitals('spo2', e.target.value)} />
              </label>
            </div>
            <div className="emr-grid-3">
              <label htmlFor={`${uid}-c-dang`} className="emr-field">
                <span className="emr-field__label">Hình thái tổn thương cấp</span>
                <input id={`${uid}-c-dang`} value={draft.acuteLesion.dang_ton_thuong || ''} onChange={(e) => setAcuteLesion('dang_ton_thuong', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-c-sl`} className="emr-field">
                <span className="emr-field__label">Số lượng nốt sẩn phù</span>
                <input id={`${uid}-c-sl`} type="number" min={0} value={draft.acuteLesion.so_luong_san_phu || ''} onChange={(e) => setAcuteLesion('so_luong_san_phu', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-c-vt`} className="emr-field">
                <span className="emr-field__label">Vị trí phân bố</span>
                <input id={`${uid}-c-vt`} value={draft.acuteLesion.vi_tri || ''} onChange={(e) => setAcuteLesion('vi_tri', e.target.value)} />
              </label>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('5') && (
        <EmrCard number="5" title="Cận lâm sàng cấp tính (NLR / PLR)" filledCount={stepStats['5']?.filled} totalCount={stepStats['5']?.total}>
          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            {hasPendingLabOrders && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0.75rem',
                  marginBottom: '0.8rem',
                  borderRadius: '8px',
                  border: '1px solid var(--dm-border)',
                  background: 'var(--dm-surface-subtle)',
                  fontSize: '0.83rem',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(draft.labResult.autoFulfillOrders)}
                  onChange={(e) => onChange((prev) => ({
                    ...prev,
                    labResult: { ...prev.labResult, autoFulfillOrders: e.target.checked },
                  }))}
                />
                <span>✓ Tự động hoàn tất các mục chỉ định CLS đã nhập đủ kết quả</span>
              </label>
            )}
            <div className="emr-grid-4">
              <LabNumberField field="wbc" label="WBC" orderBadge={labOrderBadges.wbc} value={draft.labResult.result.wbc} onChange={(v) => setLabCommon('wbc', v)} disabled={!canEditVisit} />
              <LabNumberField field="neu" label="NEU" orderBadge={labOrderBadges.neu} value={draft.labResult.detail.neu} onChange={(v) => setLabDetail('neu', v)} disabled={!canEditVisit} />
              <LabNumberField field="lym" label="LYM" orderBadge={labOrderBadges.lym} value={draft.labResult.detail.lym} onChange={(v) => setLabDetail('lym', v)} disabled={!canEditVisit} />
              <LabNumberField field="plt" label="PLT" orderBadge={labOrderBadges.plt} value={draft.labResult.detail.plt} onChange={(v) => setLabDetail('plt', v)} disabled={!canEditVisit} />

              <LabNumberField field="crp" label="CRP" orderBadge={labOrderBadges.crp} value={draft.labResult.result.crp} onChange={(v) => setLabCommon('crp', v)} disabled={!canEditVisit} />
              <LabNumberField field="ige_toan_phan" label="IgE toàn phần" orderBadge={labOrderBadges.ige_toan_phan} value={draft.labResult.result.ige_toan_phan} onChange={(v) => setLabCommon('ige_toan_phan', v)} disabled={!canEditVisit} />
              <LabNumberField field="tryptase_cap" label="Tryptase cấp" orderBadge={labOrderBadges.tryptase_cap} value={draft.labResult.detail.tryptase_cap} onChange={(v) => setLabDetail('tryptase_cap', v)} disabled={!canEditVisit} />
              <LabNumberField field="tryptase_nen" label="Tryptase nền" orderBadge={labOrderBadges.tryptase_nen} value={draft.labResult.detail.tryptase_nen} onChange={(v) => setLabDetail('tryptase_nen', v)} disabled={!canEditVisit} />
            </div>

            {(() => {
              const ratios = computeLiveAcuteRatios(draft.labResult?.detail, draft.labResult?.readonlyComputed)
              return (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginTop: '0.8rem' }}>
                  <span className="emr-metric-pill emr-metric-pill--info tabular-nums">
                    NLR: {ratios.nlr ?? 'Chưa có'}{ratios.nlr != null && ratios.isPreview ? ' (tạm tính)' : ''}
                  </span>
                  <span className="emr-metric-pill emr-metric-pill--info tabular-nums">
                    PLR: {ratios.plr ?? 'Chưa có'}{ratios.plr != null && ratios.isPreview ? ' (tạm tính)' : ''}
                  </span>
                </div>
              )
            })()}
          </fieldset>
        </EmrCard>
      )}

      {visible('6') && (
        <EmrCard
          number="6"
          title="Chẩn đoán cấp tính & Kết luận"
          filledCount={stepStats['6']?.filled}
          totalCount={stepStats['6']?.total}
          headerRight={canEditVisit ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setVisCommon('tom_tat_buoi_kham', generateClinicalSummary(draft, 'CAP'))}
            >
              ✦ Tạo nháp tóm tắt lâm sàng
            </button>
          ) : null}
        >
          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain" style={{ marginBottom: '0.85rem' }}>
            <div className="emr-field" style={{ marginBottom: '0.65rem' }}>
              <span className="emr-field__label">Phân độ chẩn đoán cấp tính (chọn 1 mức độ chính)</span>
              <div className="emr-chip-group">
                {ACUTE_DIAGNOSIS_ITEMS.map(([k, label, isDanger]) => {
                  const active = draft.record.detail[k] === true
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={active}
                      className={`emr-chip emr-chip--radio ${active ? 'emr-chip--selected' : ''} ${isDanger ? 'emr-chip--danger' : ''}`}
                      onClick={() => {
                        const nextActive = !active
                        onChange((prev) => {
                          const nextDetail = { ...prev.record.detail, [k]: nextActive }
                          if (nextActive) {
                            for (const otherKey of ACUTE_DIAGNOSIS_KEYS) {
                              if (otherKey !== k) {
                                nextDetail[otherKey] = false
                              }
                            }
                          }
                          return {
                            ...prev,
                            record: { ...prev.record, detail: nextDetail },
                          }
                        })
                      }}
                    >
                      <span className="emr-chip__indicator emr-chip__indicator--radio" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="emr-field" style={{ marginBottom: '0.65rem' }}>
              <span className="emr-field__label">Hướng xử trí nội trú</span>
              <div className="emr-chip-group">
                <button
                  type="button"
                  aria-pressed={draft.record.detail.nhap_vien === true}
                  className={`emr-chip emr-chip--check ${draft.record.detail.nhap_vien === true ? 'emr-chip--selected' : ''} emr-chip--danger`}
                  onClick={() => setRecDetail('nhap_vien', draft.record.detail.nhap_vien !== true)}
                >
                  <span className="emr-chip__indicator emr-chip__indicator--check" aria-hidden="true" />
                  <span>Chỉ định nhập viện</span>
                </button>
              </div>
            </div>

            <div className="emr-grid-2">
              <label htmlFor={`${uid}-cd-bd-cap`} className="emr-field">
                <span className="emr-field__label">Chẩn đoán lâm sàng chi tiết</span>
                <input id={`${uid}-cd-bd-cap`} value={draft.record.common.chan_doan_ban_dau_phong_kham || ''} onChange={(e) => setRecCommon('chan_doan_ban_dau_phong_kham', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-benh-phu`} className="emr-field">
                <span className="emr-field__label">Bệnh kèm theo (bệnh phụ)</span>
                <input id={`${uid}-benh-phu`} value={draft.record.detail.benh_phu || ''} onChange={(e) => setRecDetail('benh_phu', e.target.value)} placeholder="VD: Viêm họng cấp, nhiễm siêu vi, viêm mũi dị ứng…" />
              </label>
            </div>
          </fieldset>

          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-2">
              <label htmlFor={`${uid}-cap-tt`} className="emr-field emr-field--span-2">
                <span className="emr-field__label">Tóm tắt buổi khám</span>
                <textarea id={`${uid}-cap-tt`} rows={2} value={draft.visit.common.tom_tat_buoi_kham || ''} onChange={(e) => setVisCommon('tom_tat_buoi_kham', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-cap-dd`} className="emr-field">
                <span className="emr-field__label">Dặn dò &amp; dấu hiệu cần quay lại cấp cứu ngay</span>
                <textarea id={`${uid}-cap-dd`} rows={2} value={draft.visit.common.dan_do || ''} onChange={(e) => setVisCommon('dan_do', e.target.value)} />
              </label>
              <label htmlFor={`${uid}-cap-tk`} className="emr-field">
                <span className="emr-field__label">Ngày hẹn tái khám</span>
                <input id={`${uid}-cap-tk`} type="date" value={draft.visit.common.ngay_hen_tai_kham || ''} onChange={(e) => setVisCommon('ngay_hen_tai_kham', e.target.value)} />
              </label>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {!showAll && !hideInlineStepNav && (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.25rem' }}>
          <button
            type="button"
            className="secondary"
            disabled={CAP_STEPS.findIndex(([k]) => k === step) <= 0}
            onClick={() => {
              const idx = CAP_STEPS.findIndex(([k]) => k === step)
              if (idx > 0) selectStep(CAP_STEPS[idx - 1][0])
            }}
          >
            ‹ Bước trước
          </button>
          <button
            type="button"
            className="secondary"
            disabled={CAP_STEPS.findIndex(([k]) => k === step) >= CAP_STEPS.length - 1}
            onClick={() => {
              const idx = CAP_STEPS.findIndex(([k]) => k === step)
              if (idx >= 0 && idx < CAP_STEPS.length - 1) selectStep(CAP_STEPS[idx + 1][0])
            }}
          >
            Bước tiếp ›
          </button>
        </div>
      )}
      </div>
    </div>
  )
}
