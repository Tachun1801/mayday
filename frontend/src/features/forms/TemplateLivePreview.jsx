import { useId, useState } from 'react'
import { isQuestionVisible } from './forms-payload.js'

export function TemplateLivePreview({ template, initialAnswers = {} }) {
  const uid = useId()
  const [answers, setAnswers] = useState(() => ({ ...initialAnswers }))

  const sections = Array.isArray(template?.phan) ? template.phan : []
  if (sections.length === 0) return null

  const allQuestions = sections.flatMap((s) => (Array.isArray(s.cau_hoi) ? s.cau_hoi : []))
  const totalQuestions = allQuestions.length
  const visibleCount = allQuestions.filter((q) => isQuestionVisible(q, answers, allQuestions)).length

  function setAnswer(code, val) {
    setAnswers((prev) => ({ ...prev, [code]: val }))
  }

  return (
    <section className="emr-card" aria-label="Khung xem thử trực tiếp biểu mẫu động">
      <div className="emr-card__head">
        <div>
          <h3 className="emr-card__title">Xem thử trực tiếp &amp; Kiểm tra rẽ nhánh có điều kiện</h3>
          <p className="emr-card__sub">
            Đang hiển thị {visibleCount}/{totalQuestions} câu hỏi theo đáp án thử nghiệm (không ghi vào cơ sở dữ liệu)
          </p>
        </div>
        <button type="button" className="secondary" onClick={() => setAnswers({})}>
          Đặt lại dữ liệu thử
        </button>
      </div>

      {sections.map((section) => {
        const allSectionQs = Array.isArray(section.cau_hoi) ? section.cau_hoi : []
        const visibleQs = allSectionQs.filter((q) => isQuestionVisible(q, answers, allQuestions))
        return (
          <div key={section.ma_phan} style={{ marginBottom: '0.85rem' }}>
            <h4 style={{ margin: '0 0 0.5rem' }}>{section.tieu_de}</h4>
            {allSectionQs.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--dm-text-muted)' }}>
                Phần này chưa có câu hỏi nào.
              </p>
            ) : visibleQs.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--dm-text-muted)' }}>
                Các câu hỏi trong phần này đang ẩn theo điều kiện câu hỏi cha.
              </p>
            ) : (
              <div className="emr-grid-2">
                {visibleQs.map((q) => {
                  const qType = q.loai || q.loai_cau_hoi
                  const code = q.ma_code
                  const val = answers[code]
                  const fId = `${uid}-${code}`
                  return (
                    <div key={q.ma_cau_hoi || code} className="emr-field">
                      <label htmlFor={fId} className="emr-field__label">
                        <span>{q.noi_dung}{q.bat_buoc ? ' *' : ''}</span>
                        {q.ma_code_cau_hoi_cha && (
                          <span className="emr-prov-badge emr-prov-badge--patient">
                            Phụ thuộc {q.ma_code_cau_hoi_cha}
                          </span>
                        )}
                      </label>

                      {qType === 'CO_KHONG' && (
                        <div className="emr-chip-group">
                          {[
                            [true, 'Có'],
                            [false, 'Không'],
                          ].map(([bVal, bLabel]) => (
                            <button
                              key={String(bVal)}
                              type="button"
                              aria-pressed={val === bVal}
                              className={`emr-chip ${val === bVal ? 'emr-chip--selected' : ''}`}
                              onClick={() => setAnswer(code, val === bVal ? null : bVal)}
                            >
                              {bLabel}
                            </button>
                          ))}
                        </div>
                      )}

                      {qType === 'CHON_MOT' && (
                        <select id={fId} value={val ?? ''} onChange={(e) => setAnswer(code, e.target.value)}>
                          <option value="">-- Chọn thử một đáp án --</option>
                          {(q.lua_chon || []).map((opt) => (
                            <option key={opt.ma_code} value={opt.ma_code}>{opt.noi_dung}</option>
                          ))}
                        </select>
                      )}

                      {qType === 'CHON_NHIEU' && (
                        <div className="emr-chip-group">
                          {(q.lua_chon || []).map((opt) => {
                            const arr = Array.isArray(val) ? val : []
                            const picked = arr.includes(opt.ma_code)
                            return (
                              <button
                                key={opt.ma_code}
                                type="button"
                                aria-pressed={picked}
                                className={`emr-chip ${picked ? 'emr-chip--selected' : ''}`}
                                onClick={() => setAnswer(
                                  code,
                                  picked ? arr.filter((x) => x !== opt.ma_code) : [...arr, opt.ma_code],
                                )}
                              >
                                {opt.noi_dung}
                              </button>
                            )
                          })}
                        </div>
                      )}

                      {qType === 'SO' && (
                        <input
                          id={fId}
                          type="number"
                          value={val ?? ''}
                          onChange={(e) => setAnswer(code, e.target.value === '' ? '' : Number(e.target.value))}
                        />
                      )}

                      {qType === 'NGAY' && (
                        <input id={fId} type="date" value={val ?? ''} onChange={(e) => setAnswer(code, e.target.value)} />
                      )}

                      {(qType === 'CHU' || !['CO_KHONG', 'CHON_MOT', 'CHON_NHIEU', 'SO', 'NGAY'].includes(qType)) && (
                        <input id={fId} value={val ?? ''} onChange={(e) => setAnswer(code, e.target.value)} placeholder="Nhập thử câu trả lời…" />
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
