import { useId, useState } from 'react'
import { isQuestionVisible } from '../forms/forms-payload.js'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { ChipCheckboxGroup, ChipRadioGroup, EmrCard } from './EmrControls.jsx'

export function EmrCustomSteps({
  templateStructure,
  answers = {},
  formId = null,
  formStatus = 'DANG_TRA_LOI',
  writable = false,
  submitting = false,
  onChangeAnswer,
  onSubmitForm = null,
}) {
  const uid = useId()
  const sections = Array.isArray(templateStructure?.phan) ? templateStructure.phan : []
  const [selectedSectionId, setSelectedSectionId] = useState('')
  const [showAll, setShowAll] = useState(true)
  const [confirmSubmit, setConfirmSubmit] = useState(false)

  if (!templateStructure || !Array.isArray(templateStructure.phan)) {
    return (
      <section className="emr-card">
        <h2 className="emr-card__title">Biểu mẫu bệnh án tùy chỉnh</h2>
        <p role="status">Hồ sơ chưa tải được cấu trúc biểu mẫu động hoặc biểu mẫu chưa có phần câu hỏi.</p>
      </section>
    )
  }

  const allQuestions = sections.flatMap((sec) => (Array.isArray(sec.cau_hoi) ? sec.cau_hoi : []))
  const activeSectionId = sections.some((sec) => String(sec.ma_phan) === selectedSectionId)
    ? selectedSectionId
    : (sections[0] ? String(sections[0].ma_phan) : '')
  const visibleSections = showAll
    ? sections
    : sections.filter((sec) => String(sec.ma_phan) === activeSectionId)

  const cardsContent = (
    <div className="emr-steps-content">
      <section className="emr-card" style={{ marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
            <strong>{templateStructure.ten_mau || 'Biểu mẫu bệnh án chuyên khoa'}</strong>
            {formId && <span className="badge badge-neutral tabular-nums">Phiếu #{formId}</span>}
            <span className={`badge ${formStatus === 'DA_NOP' ? 'badge-completed' : 'badge-draft'}`}>
              {formatEnumDisplay(null, formStatus)}
            </span>
          </div>
          {writable && formStatus === 'DANG_TRA_LOI' && onSubmitForm && (
            <div className="confirm-actions-row">
              {confirmSubmit ? (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setConfirmSubmit(false)
                      onSubmitForm()
                    }}
                  >
                    {submitting ? 'Đang nộp phiếu…' : 'Xác nhận nộp phiếu'}
                  </button>
                  <button type="button" className="secondary" disabled={submitting} onClick={() => setConfirmSubmit(false)}>
                    Hủy
                  </button>
                </>
              ) : (
                <button type="button" className="secondary" disabled={submitting} onClick={() => setConfirmSubmit(true)}>
                  Nộp phiếu chính thức
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      {visibleSections.map((sec, sIdx) => {
        const questions = Array.isArray(sec.cau_hoi) ? sec.cau_hoi : []
        const visibleQuestions = questions.filter((q) => isQuestionVisible(q, answers, allQuestions))
        const filledInSec = visibleQuestions.filter((q) => {
          const v = answers[q.ma_code]
          return v !== undefined && v !== null && String(v).trim() !== ''
        }).length
        return (
          <EmrCard
            key={sec.ma_phan}
            number={sIdx + 1}
            title={sec.tieu_de}
            subtitle={sec.mo_ta || null}
            filledCount={filledInSec}
            totalCount={visibleQuestions.length}
          >
            <fieldset disabled={!writable} className="emr-fieldset-plain">
              <div className="emr-grid-2">
                {visibleQuestions.map((q) => {
                  const code = q.ma_code
                  const qType = q.loai || q.loai_cau_hoi
                  const val = answers[code]
                  const options = Array.isArray(q.lua_chon) ? q.lua_chon : []
                  const fieldId = `${uid}-${code}`
                  return (
                    <div key={q.ma_cau_hoi || code} className="emr-field">
                      <label htmlFor={fieldId} className="emr-field__label">
                        <span>{q.noi_dung}{q.bat_buoc ? ' *' : ''}</span>
                        {q.don_vi && <span className="emr-unit-suffix">({q.don_vi})</span>}
                      </label>

                      {qType === 'CO_KHONG' && (
                        <ChipRadioGroup
                          ariaLabel={q.noi_dung}
                          disabled={!writable}
                          value={val === true || val === 'true' ? true : val === false || val === 'false' ? false : null}
                          onChange={(next) => onChangeAnswer(code, next)}
                          options={[{ value: true, label: 'Có' }, { value: false, label: 'Không' }]}
                        />
                      )}

                      {qType === 'CHON_MOT' && (
                        <ChipRadioGroup
                          ariaLabel={q.noi_dung}
                          disabled={!writable}
                          value={val ?? ''}
                          onChange={(next) => onChangeAnswer(code, next)}
                          options={options.map((o) => ({ value: o.ma_code, label: o.noi_dung }))}
                        />
                      )}

                      {qType === 'CHON_NHIEU' && (
                        <ChipCheckboxGroup
                          ariaLabel={q.noi_dung}
                          disabled={!writable}
                          values={Array.isArray(val) ? val : []}
                          onChange={(next) => onChangeAnswer(code, next)}
                          options={options.map((o) => ({ value: o.ma_code, label: o.noi_dung }))}
                        />
                      )}

                      {qType === 'SO' && (
                        <input
                          id={fieldId}
                          type="number"
                          step="any"
                          disabled={!writable}
                          min={q.gia_tri_nho_nhat ?? undefined}
                          max={q.gia_tri_lon_nhat ?? undefined}
                          value={val ?? ''}
                          onChange={(e) => onChangeAnswer(code, e.target.value === '' ? null : Number(e.target.value))}
                        />
                      )}

                      {qType === 'NGAY' && (
                        <input
                          id={fieldId}
                          type="date"
                          disabled={!writable}
                          value={val ?? ''}
                          onChange={(e) => onChangeAnswer(code, e.target.value)}
                        />
                      )}

                      {(qType === 'CHU' || !['CO_KHONG', 'CHON_MOT', 'CHON_NHIEU', 'SO', 'NGAY'].includes(qType)) && (
                        <textarea
                          id={fieldId}
                          rows={2}
                          disabled={!writable}
                          value={val ?? ''}
                          onChange={(e) => onChangeAnswer(code, e.target.value)}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            </fieldset>
          </EmrCard>
        )
      })}
    </div>
  )

  if (sections.length <= 1) {
    return cardsContent
  }

  return (
    <div className="emr-steps-layout">
      <div className="emr-stepper" role="navigation" aria-label="Mục lục các phần biểu mẫu động">
        <div className="emr-stepper__group">Các phần biểu mẫu</div>
        {sections.map((sec, idx) => {
          const secId = String(sec.ma_phan)
          const isActive = !showAll && activeSectionId === secId
          return (
            <button
              key={secId}
              type="button"
              className={`emr-step-pill ${isActive ? 'emr-step-pill--active' : ''}`}
              onClick={() => {
                setShowAll(false)
                setSelectedSectionId(secId)
              }}
            >
              <span className="emr-step-num">{idx + 1}</span>
              <span>{sec.tieu_de}</span>
            </button>
          )
        })}
        <button
          type="button"
          className="secondary emr-stepper__toggle"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? 'Xem từng phần' : 'Mở toàn bộ các phần'}
        </button>
      </div>
      {cardsContent}
    </div>
  )
}
