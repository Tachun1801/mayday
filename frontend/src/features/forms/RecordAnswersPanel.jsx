import { useEffect, useId, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { buildAnswersPayload, describeExcludedBenhAnNotice, isQuestionVisible } from './forms-payload.js'

export function RecordAnswersPanel({ recordId, visitId = null, recordType = null, initialTemplateId = null, excludeBenhAn = false, writable = false }) {
  const { session, signOut } = useSession()
  const id = useId()
  const [revision, setRevision] = useState(0)
  const [values, setValues] = useState({})
  const [busy, setBusy] = useState(false)
  const [confirmSubmitId, setConfirmSubmitId] = useState('')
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
  const forms = Array.isArray(answersState.data?.forms) ? answersState.data.forms : []
  const customDraft = forms.find((f) => f.type === 'BENH_AN' && f.status !== 'DA_NOP') || null
  const customTemplateId = initialTemplateId || customDraft?.template_id || forms.find((f) => f.type === 'BENH_AN')?.template_id || null
  const useCustomTemplate = Boolean(session?.user?.staff_id && (recordType === 'TUY_CHINH' || customTemplateId))
  const customTplState = useResource(
    useCustomTemplate && customTemplateId && !excludeBenhAn ? `/templates/${encodeURIComponent(customTemplateId)}` : '',
    { enabled: Boolean(session?.token && useCustomTemplate && customTemplateId && !excludeBenhAn) },
  )
  const classifyState = useResource('/medical_records/classify-questions', {
    enabled: Boolean(session?.token && writable && !useCustomTemplate),
  })
  const classificationsState = useResource(
    recordId ? `/medical_records/${encodeURIComponent(recordId)}/classifications` : '',
    { enabled: Boolean(session?.token && recordId), refreshKey: revision },
  )

  const templateSourceState = useCustomTemplate ? customTplState : classifyState
  const activeTemplate = templateSourceState.data?.ma_mau ? templateSourceState.data : null
  const sections = Array.isArray(activeTemplate?.phan) ? activeTemplate.phan : []
  const allQuestions = sections.flatMap((section) => section.cau_hoi || [])
  const questionLabels = new Map(allQuestions.map((q) => [q.ma_code, q.noi_dung]))
  const excludedBenhAnNotice = describeExcludedBenhAnNotice(forms, excludeBenhAn)
  const visibleForms = (visitId
    ? forms.filter((f) => !f.visit_id || String(f.visit_id) === String(visitId))
    : forms).filter((f) => !(excludeBenhAn && (f.type === 'BENH_AN' || f.loai_mau === 'BENH_AN')))
  const allowInlineForm = writable && !(excludeBenhAn && useCustomTemplate)
  const existingDraft = activeTemplate
    ? (visibleForms.find((f) => String(f.template_id) === String(activeTemplate.ma_mau) && f.status !== 'DA_NOP' && (!visitId || String(f.visit_id || '') === String(visitId)))
      || (!visitId ? visibleForms.find((f) => f.type === activeTemplate.loai_mau && f.status !== 'DA_NOP') : null)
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
        visitId: existingDraft ? null : visitId,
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

  async function handleFormalSubmit(formId) {
    if (busy || !session?.token || !recordId || !formId) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      await requestApi(`/medical_records/${encodeURIComponent(recordId)}/forms/${encodeURIComponent(formId)}/submit`, {
        method: 'POST',
        token: session.token,
        signal: controller.signal,
        data: {},
      })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setNotice(`Đã nộp chính thức phiếu #${formId}.`)
      setConfirmSubmitId('')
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

  const classifications = Array.isArray(classificationsState.data?.items) ? classificationsState.data.items : []

  return <section>
    <h2>Câu trả lời biểu mẫu động</h2>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert" className="error">{actionError}</p>}
    {classifications.length > 0 && (
      <div className="clinical-detail" style={{ marginBottom: '0.85rem' }}>
        <strong>Đối chiếu phân loại đã chốt:</strong>{' '}
        {classifications.map((c) => `Phiếu #${c.ma_phieu}: gợi ý ${c.ket_qua_goi_y} → bác sĩ chốt ${c.ket_qua_bac_si_chot}`).join(' · ')}
      </div>
    )}
    <ResourceState {...answersState} />
    {!answersState.loading && !answersState.error && (
      visibleForms.length === 0 ? <p>{excludedBenhAnNotice || 'Chưa có câu trả lời biểu mẫu bổ sung nào được lưu trên hồ sơ này.'}</p> : (
        <ul className="card-list">
          {visibleForms.map((form) => (
            <li key={form.form_id} style={{ display: 'grid', width: '100%' }}>
              <div className="confirm-actions-row">
                <strong>Phiếu #{form.form_id}</strong>
                <span>(Mẫu #{form.template_id} · {showValue(form.type)} · {showValue(form.status)})</span>
                {writable && form.status === 'DANG_TRA_LOI' && form.type !== 'PHAN_LOAI' && (
                  confirmSubmitId === String(form.form_id) ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => handleFormalSubmit(form.form_id)}>
                        {busy ? 'Đang nộp…' : 'Xác nhận nộp phiếu'}
                      </button>
                      <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmSubmitId('')}>
                        Hủy
                      </button>
                    </>
                  ) : (
                    <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmSubmitId(String(form.form_id))}>
                      Nộp phiếu chính thức
                    </button>
                  )
                )}
              </div>
              <dl className="details" style={{ width: '100%' }}>
                {Object.entries(form.answers || {}).map(([code, val]) => {
                  const optMap = form.option_labels?.[code]
                  const renderVal = (v) => (optMap && Object.hasOwn(optMap, String(v)) ? optMap[String(v)] : showValue(v))
                  return (
                    <div key={code}>
                      <dt>{form.question_labels?.[code] || questionLabels.get(code) || code}</dt>
                      <dd>{Array.isArray(val) ? val.map(renderVal).join(', ') : renderVal(val)}</dd>
                    </div>
                  )
                })}
              </dl>
            </li>
          ))}
        </ul>
      )
    )}

    {allowInlineForm && (
      <div>
        <ResourceState {...templateSourceState} />
        {!templateSourceState.loading && !templateSourceState.error && (
          !activeTemplate || allQuestions.length === 0 ? (
            <p role="status">
              {session?.user?.staff_id
                ? 'Chưa có bộ câu hỏi biểu mẫu đang phát hành (bác sĩ/quản trị có thể tạo và phát hành tại mục Biểu mẫu động).'
                : 'Hiện chưa có biểu mẫu cần điền thêm cho hồ sơ này.'}
            </p>
          ) : (
            <form onSubmit={submitAnswers} className="intake-form" aria-busy={busy}>
              <fieldset disabled={busy}>
                <legend>Điền &amp; lưu câu trả lời ({activeTemplate.ten_mau})</legend>
                {sections.map((section) => (
                  <div key={section.ma_phan} style={{ display: 'grid', gap: '0.85rem' }}>
                    <h3>{section.tieu_de}</h3>
                    {(section.cau_hoi || []).filter((q) => isQuestionVisible(q, values, allQuestions)).map((q) => {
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
                          min={q.loai === 'SO' && (q.nho_nhat ?? q.gia_tri_nho_nhat) != null ? (q.nho_nhat ?? q.gia_tri_nho_nhat) : undefined}
                          max={q.loai === 'SO' && (q.lon_nhat ?? q.gia_tri_lon_nhat) != null ? (q.lon_nhat ?? q.gia_tri_lon_nhat) : undefined}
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
