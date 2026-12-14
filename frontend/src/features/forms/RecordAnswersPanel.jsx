import { useEffect, useId, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { buildAnswersPayload } from './forms-payload.js'

export function RecordAnswersPanel({ recordId, writable = false }) {
  const { session, signOut } = useSession()
  const id = useId()
  const [revision, setRevision] = useState(0)
  const [values, setValues] = useState({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)
  const hydratedKeyRef = useRef('')

  useEffect(() => {
    sessionRef.current = session
  }, [session])

  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  const answersPath = recordId ? `/medical_records/${encodeURIComponent(recordId)}/answers` : ''
  const answersState = useResource(answersPath, { enabled: Boolean(session?.token && answersPath), refreshKey: revision })
  const classifyState = useResource('/medical_records/classify-questions', { enabled: Boolean(session?.token && writable) })

  const forms = Array.isArray(answersState.data?.forms) ? answersState.data.forms : []
  const activeTemplate = classifyState.data?.ma_mau ? classifyState.data : null
  const sections = Array.isArray(activeTemplate?.phan) ? activeTemplate.phan : []
  const allQuestions = sections.flatMap((section) => section.cau_hoi || [])
  const questionLabels = new Map(allQuestions.map((q) => [q.ma_code, q.noi_dung]))
  const existingDraft = activeTemplate
    ? (forms.find((f) => String(f.template_id) === String(activeTemplate.ma_mau) && f.status !== 'DA_NOP')
      || forms.find((f) => f.type === activeTemplate.loai_mau && f.status !== 'DA_NOP')
      || null)
    : null
  const draftHydrateKey = `${recordId}:${existingDraft?.form_id || 'new'}:${revision}:${answersState.loading ? 'L' : 'R'}`

  useEffect(() => {
    if (answersState.loading || answersState.error) return
    if (hydratedKeyRef.current === draftHydrateKey) return
    hydratedKeyRef.current = draftHydrateKey
    const next = {}
    for (const [code, val] of Object.entries(existingDraft?.answers || {})) {
      if (val === null || val === undefined) continue
      if (typeof val === 'boolean') next[code] = val ? 'true' : 'false'
      else if (Array.isArray(val)) next[code] = val
      else next[code] = String(val)
    }
    setValues(next)
  }, [answersState.loading, answersState.error, draftHydrateKey, existingDraft])

  function setAnswer(code, value) {
    setValues((prev) => ({ ...prev, [code]: value }))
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

  async function submitAnswers(event) {
    event.preventDefault()
    if (busy || !session?.token || !activeTemplate) return
    let payload
    try {
      payload = buildAnswersPayload({
        formId: existingDraft?.form_id || null,
        templateId: existingDraft ? null : activeTemplate.ma_mau,
        questions: allQuestions,
        values,
      })
    } catch (err) {
      setActionError(err.message)
      return
    }
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      await requestApi(answersPath, { method: 'PUT', token: session.token, signal: controller.signal, data: payload })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setNotice('Đã lưu câu trả lời biểu mẫu động.')
      setRevision((value) => value + 1)
    } catch (failure) {
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      if (failure.status === 401) {
        signOut(expectedSessionId)
        return
      }
      setActionError(failure.message)
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      if (!controller.signal.aborted && sessionRef.current?.id === expectedSessionId) setBusy(false)
    }
  }

  return <section>
    <h2>Câu trả lời biểu mẫu động</h2>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert" className="error">{actionError}</p>}
    <ResourceState {...answersState} />
    {!answersState.loading && !answersState.error && (
      forms.length === 0 ? <p>Chưa có câu trả lời biểu mẫu nào được lưu trên hồ sơ này.</p> : (
        <ul>
          {forms.map((form) => (
            <li key={form.form_id}>
              <strong>Phiếu #{form.form_id}</strong> (Mẫu #{form.template_id} · {form.type} · {form.status})
              <dl>
                {Object.entries(form.answers || {}).map(([code, val]) => (
                  <div key={code}>
                    <dt>{questionLabels.get(code) || code}</dt>
                    <dd>{Array.isArray(val) ? val.join(', ') : showValue(val)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )
    )}

    {writable && (
      <div>
        <ResourceState {...classifyState} />
        {!classifyState.loading && !classifyState.error && (
          !activeTemplate || allQuestions.length === 0 ? (
            <p role="status">Chưa có bộ câu hỏi phân loại đang phát hành (bác sĩ/quản trị có thể tạo và phát hành tại mục Biểu mẫu động).</p>
          ) : (
            <form onSubmit={submitAnswers} className="intake-form" aria-busy={busy}>
              <fieldset disabled={busy}>
                <legend>Điền & lưu câu trả lời ({activeTemplate.ten_mau})</legend>
                {sections.map((section) => (
                  <div key={section.ma_phan}>
                    <h3>{section.tieu_de}</h3>
                    {(section.cau_hoi || []).map((q) => {
                      const fieldId = `${id}-${q.ma_code}`
                      if (q.loai === 'CO_KHONG') {
                        return <label key={q.ma_code} htmlFor={fieldId}>{q.noi_dung}
                          <select id={fieldId} value={values[q.ma_code] ?? ''} onChange={(e) => setAnswer(q.ma_code, e.target.value)}>
                            <option value="">-- Chưa chọn --</option>
                            <option value="true">Có</option>
                            <option value="false">Không</option>
                          </select>
                        </label>
                      }
                      if (q.loai === 'CHON_MOT') {
                        return <label key={q.ma_code} htmlFor={fieldId}>{q.noi_dung}
                          <select id={fieldId} value={values[q.ma_code] ?? ''} onChange={(e) => setAnswer(q.ma_code, e.target.value)}>
                            <option value="">-- Chưa chọn --</option>
                            {(q.lua_chon || []).map((opt) => <option key={opt.ma_code} value={opt.ma_code}>{opt.noi_dung}</option>)}
                          </select>
                        </label>
                      }
                      if (q.loai === 'CHON_NHIEU') {
                        const selected = Array.isArray(values[q.ma_code]) ? values[q.ma_code] : []
                        return <fieldset key={q.ma_code}><legend>{q.noi_dung}</legend>
                          {(q.lua_chon || []).map((opt) => (
                            <label key={opt.ma_code}>
                              <input type="checkbox" checked={selected.includes(opt.ma_code)} onChange={() => toggleMulti(q.ma_code, opt.ma_code)} />
                              {' '}{opt.noi_dung}
                            </label>
                          ))}
                        </fieldset>
                      }
                      return <label key={q.ma_code} htmlFor={fieldId}>
                        {q.noi_dung}{q.don_vi ? ` (${q.don_vi})` : ''}{q.bat_buoc ? ' *' : ''}
                        <input
                          id={fieldId}
                          type={q.loai === 'NGAY' ? 'date' : q.loai === 'SO' ? 'number' : 'text'}
                          step={q.loai === 'SO' ? 'any' : undefined}
                          min={q.loai === 'SO' && q.gia_tri_nho_nhat != null ? q.gia_tri_nho_nhat : undefined}
                          max={q.loai === 'SO' && q.gia_tri_lon_nhat != null ? q.gia_tri_lon_nhat : undefined}
                          value={values[q.ma_code] ?? ''}
                          onChange={(e) => setAnswer(q.ma_code, e.target.value)}
                        />
                      </label>
                    })}
                  </div>
                ))}
                <button type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu câu trả lời'}</button>
              </fieldset>
            </form>
          )
        )}
      </div>
    )}
  </section>
}
