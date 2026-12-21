import { useId, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { RecordTypeBadge } from '../../shared/ui/StatusBadge.jsx'
import { useSession } from '../auth/context.js'
import { classifyTemplateFromApi } from './classify-template.js'
import { buildAnswersPayload, isQuestionVisible } from './forms-payload.js'

export function ClassificationAssistant({ patientId = null, onSuggested }) {
  const { session, signOut } = useSession()
  const id = useId()
  const [values, setValues] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const state = useResource('/medical_records/classify-questions', {
    enabled: Boolean(session?.token),
  })
  const sourceTemplate = classifyTemplateFromApi(state.data)
  const template = sourceTemplate?.ma_mau ? sourceTemplate : null
  const sections = Array.isArray(template?.phan) ? template.phan : []
  const allQuestions = sections.flatMap((sec) => sec.cau_hoi || [])

  function setAnswer(code, val) {
    setValues((prev) => ({ ...prev, [code]: val }))
  }

  function toggleMulti(code, optionCode) {
    setValues((prev) => {
      const current = Array.isArray(prev[code]) ? prev[code] : []
      return {
        ...prev,
        [code]: current.includes(optionCode) ? current.filter((item) => item !== optionCode) : [...current, optionCode],
      }
    })
  }

  async function handleClassify(event) {
    event.preventDefault()
    if (busy || !session?.token || !template) return
    let payload
    try {
      const built = buildAnswersPayload({ questions: allQuestions, values })
      payload = { answers: built.answers }
      if (patientId) payload.patient_id = String(patientId)
    } catch (err) {
      setError(err.message)
      return
    }
    const expectedSessionId = session.id
    setBusy(true)
    setError('')
    try {
      const data = await requestApi('/medical_records/classify', {
        method: 'POST',
        token: session.token,
        data: payload,
      })
      setResult(data)
      onSuggested?.(data)
    } catch (failure) {
      if (failure.status === 401) signOut(expectedSessionId)
      else setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <details style={{ marginBottom: '1rem' }}>
      <summary>Gợi ý phân loại bệnh án theo bộ câu hỏi (CAP / MAN)</summary>
      <div style={{ marginTop: '0.75rem' }}>
        <ResourceState {...state} />
        {!state.loading && !state.error && (
          !template || allQuestions.length === 0 ? (
            <p role="status">Hiện chưa có bộ câu hỏi phân loại đang phát hành.</p>
          ) : (
            <form onSubmit={handleClassify} className="intake-form" aria-busy={busy}>
              <fieldset disabled={busy}>
                <legend>{template.ten_mau || 'Bộ câu hỏi phân loại'}</legend>
                {sections.map((section) => (
                  <div key={section.ma_phan} style={{ display: 'grid', gap: '0.75rem' }}>
                    {section.tieu_de && <h3>{section.tieu_de}</h3>}
                    {(section.cau_hoi || []).filter((q) => isQuestionVisible(q, values)).map((q) => {
                      const fieldId = `${id}-${q.ma_code}`
                      if (q.loai === 'CO_KHONG') {
                        return (
                          <label key={q.ma_code} htmlFor={fieldId}>{q.noi_dung}
                            <select id={fieldId} value={values[q.ma_code] ?? ''} onChange={(e) => setAnswer(q.ma_code, e.target.value)}>
                              <option value="">-- Chưa chọn --</option>
                              <option value="true">Có</option>
                              <option value="false">Không</option>
                            </select>
                          </label>
                        )
                      }
                      if (q.loai === 'CHON_MOT') {
                        return (
                          <label key={q.ma_code} htmlFor={fieldId}>{q.noi_dung}
                            <select id={fieldId} value={values[q.ma_code] ?? ''} onChange={(e) => setAnswer(q.ma_code, e.target.value)}>
                              <option value="">-- Chưa chọn --</option>
                              {(q.lua_chon || []).map((opt) => <option key={opt.ma_code} value={opt.ma_code}>{opt.noi_dung}</option>)}
                            </select>
                          </label>
                        )
                      }
                      if (q.loai === 'CHON_NHIEU') {
                        const selected = Array.isArray(values[q.ma_code]) ? values[q.ma_code] : []
                        return (
                          <fieldset key={q.ma_code}><legend>{q.noi_dung}</legend>
                            {(q.lua_chon || []).map((opt) => (
                              <label key={opt.ma_code}>
                                <input type="checkbox" checked={selected.includes(opt.ma_code)} onChange={() => toggleMulti(q.ma_code, opt.ma_code)} />
                                {' '}{opt.noi_dung}
                              </label>
                            ))}
                          </fieldset>
                        )
                      }
                      return (
                        <label key={q.ma_code} htmlFor={fieldId}>
                          {q.noi_dung}{q.don_vi ? ` (${q.don_vi})` : ''}
                          <input
                            id={fieldId}
                            type={q.loai === 'NGAY' ? 'date' : q.loai === 'SO' ? 'number' : 'text'}
                            step={q.loai === 'SO' ? 'any' : undefined}
                            value={values[q.ma_code] ?? ''}
                            onChange={(e) => setAnswer(q.ma_code, e.target.value)}
                          />
                        </label>
                      )
                    })}
                  </div>
                ))}
                <button type="submit" disabled={busy}>{busy ? 'Đang phân loại…' : 'Nhận gợi ý phân loại'}</button>
              </fieldset>
            </form>
          )
        )}
        {error && <p role="alert" className="error">{error}</p>}
        {result && (
          <div className="clinical-detail" role="status" style={{ marginTop: '0.75rem' }}>
            Gợi ý: <RecordTypeBadge type={result.suggested_type} /> · {result.template_name} (Phiếu phân loại #{result.classification_form_id})
          </div>
        )}
      </div>
    </details>
  )
}
