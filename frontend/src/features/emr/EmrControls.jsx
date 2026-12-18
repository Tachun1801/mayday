import { useId, useState } from 'react'
import { evaluateLabFlag } from '../../shared/ui/clinical-labels.js'

export function EmrCard({
  number = null,
  title,
  subtitle = null,
  filledCount = null,
  totalCount = null,
  defaultCollapsed = false,
  id = undefined,
  headerRight = null,
  children,
}) {
  const [collapsed, setCollapsed] = useState(Boolean(defaultCollapsed))
  const hasCount = totalCount != null && Number(totalCount) > 0
  const safeFilled = Math.max(0, Number(filledCount ?? 0))
  const safeTotal = Math.max(0, Number(totalCount ?? 0))
  const isFull = hasCount && safeFilled >= safeTotal

  return (
    <section id={id} className={`emr-card ${collapsed ? 'emr-card--collapsed' : ''}`}>
      <div className="emr-card__head">
        <button
          type="button"
          className="emr-card__toggle"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
        >
          {number != null && <span className="emr-card__no">{number}</span>}
          <span className="emr-card__title-wrap">
            <span className="emr-card__title">{title}</span>
            {subtitle && <span className="emr-card__sub">{subtitle}</span>}
          </span>
          {hasCount && (
            <span className={`emr-cf ${isFull ? 'emr-cf--full' : safeFilled > 0 ? 'emr-cf--part' : ''}`}>
              {safeFilled}/{safeTotal}
            </span>
          )}
          <span className="emr-card__chev" aria-hidden="true">▾</span>
        </button>
        {headerRight && <div className="emr-card__actions">{headerRight}</div>}
      </div>
      <div className="emr-card__body" hidden={collapsed}>
        {children}
      </div>
    </section>
  )
}

export function VisualRadioCards({
  value,
  options = [],
  onChange,
  disabled = false,
  allowClear = true,
  ariaLabel,
}) {
  return (
    <div className="emr-rcards" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const selected = value === opt.value
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={`emr-rcard ${selected ? 'emr-rcard--active' : ''}`}
            onClick={() => {
              if (disabled) return
              if (selected && allowClear) {
                onChange(typeof opt.value === 'boolean' ? null : '')
              } else {
                onChange(opt.value)
              }
            }}
          >
            {opt.svg && <div className="emr-rcard__art" aria-hidden="true">{opt.svg}</div>}
            <div className="emr-rcard__foot">
              <span className="emr-rcard__dot" aria-hidden="true" />
              <span className="emr-rcard__text">
                <span className="emr-rcard__label">{opt.label}</span>
                {opt.hint && <span className="emr-rcard__hint">{opt.hint}</span>}
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function ChipRadioGroup({
  value,
  options,
  onChange,
  disabled = false,
  allowClear = true,
  dangerValues = [],
  ariaLabel,
}) {
  return (
    <div className="emr-chip-group" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const selected = value === opt.value
        const isDanger = dangerValues.includes(opt.value)
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={`emr-chip emr-chip--radio ${selected ? 'emr-chip--selected' : ''} ${isDanger ? 'emr-chip--danger' : ''}`}
            onClick={() => {
              if (disabled) return
              if (selected && allowClear) {
                onChange(typeof opt.value === 'boolean' ? null : '')
              } else {
                onChange(opt.value)
              }
            }}
          >
            <span className="emr-chip__indicator emr-chip__indicator--radio" aria-hidden="true" />
            {opt.icon || null}
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function ChipCheckboxGroup({
  values = [],
  options,
  onChange,
  disabled = false,
  exclusiveValues = [],
  dangerValues = [],
  ariaLabel,
}) {
  const current = Array.isArray(values) ? values : []
  return (
    <div className="emr-chip-group" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const selected = current.includes(opt.value)
        const isDanger = dangerValues.includes(opt.value)
        return (
          <button
            key={String(opt.value)}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={`emr-chip emr-chip--check ${selected ? 'emr-chip--selected' : ''} ${isDanger ? 'emr-chip--danger' : ''}`}
            onClick={() => {
              if (disabled) return
              if (selected) {
                onChange(current.filter((item) => item !== opt.value))
                return
              }
              if (exclusiveValues.includes(opt.value)) {
                onChange([opt.value])
                return
              }
              const cleaned = current.filter((item) => !exclusiveValues.includes(item))
              onChange([...cleaned, opt.value])
            }}
          >
            <span className="emr-chip__indicator emr-chip__indicator--check" aria-hidden="true" />
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function LabNumberField({
  field,
  label,
  value,
  onChange,
  unit = '',
  disabled = false,
  placeholder = '',
  orderBadge = null,
}) {
  const id = useId()
  const flagInfo = evaluateLabFlag(field, value)
  return (
    <label htmlFor={id} className="emr-field">
      <span className="emr-field__label">
        <span>{label}</span>
        {orderBadge && (
          <span className={`emr-metric-pill ${orderBadge.urgent ? 'emr-metric-pill--danger' : 'emr-metric-pill--warn'}`}>
            {orderBadge.label}
          </span>
        )}
        {flagInfo.flag && (
          <span className={`emr-lab-flag emr-lab-flag--${flagInfo.flag}`}>
            {flagInfo.label}
          </span>
        )}
      </span>
      <div className="emr-unit-wrap">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          disabled={disabled}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        {(unit || flagInfo.rangeText) && (
          <span className="emr-unit-suffix">{unit || flagInfo.rangeText}</span>
        )}
      </div>
    </label>
  )
}

export function ProvenanceTag({ path, provenance, onRevert, disabled = false }) {
  if (!provenance) return null
  const isPatient = provenance.patientFields?.includes(path)
  if (!isPatient) return null
  const isEdited = provenance.editedFields?.includes(path)
  if (!isEdited) {
    return <span className="emr-prov-badge emr-prov-badge--patient">BN tự khai</span>
  }
  return (
    <span className="emr-prov-badge emr-prov-badge--edited">
      <span>BS đã chỉnh</span>
      {!disabled && onRevert && (
        <button
          type="button"
          className="emr-revert-btn"
          title="Hoàn tác về giá trị bệnh nhân tự khai ban đầu"
          onClick={(e) => {
            e.preventDefault()
            onRevert(path)
          }}
        >
          ↺
        </button>
      )}
    </span>
  )
}
