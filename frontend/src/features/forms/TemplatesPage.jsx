import { useEffect, useId, useRef, useState } from 'react'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction, isAdminRole } from '../auth/session.js'
import {
  QUESTION_TYPES,
  buildQuestionPayload,
  buildQuestionUpdatePayload,
  buildSectionPayload,
  buildSectionUpdatePayload,
  buildTemplateCopyPayload,
  buildTemplatePayload,
  buildTemplateUpdatePayload,
  findTemplatesReplacedByPublish,
  questionTypeLabel,
  slugifyUpperCode,
  templateStatusLabel,
  templateVisibilityLabel,
} from './forms-payload.js'
import { TemplateLivePreview } from './TemplateLivePreview.jsx'

export function TemplateShareCopyActions({
  template,
  isAuthor = false,
  canWrite = true,
  busy = false,
  onToggleVisibility,
  onCopy,
}) {
  const id = useId()
  const [copyCode, setCopyCode] = useState('')
  const type = template?.type ?? template?.loai_mau
  if (type !== 'BENH_AN') return null
  const visibility = template?.visibility ?? template?.pham_vi_chia_se ?? 'RIENG_TU'
  const isPublic = visibility === 'CONG_KHAI'
  const nextVisibility = isPublic ? 'RIENG_TU' : 'CONG_KHAI'

  function submitCopy(event) {
    event.preventDefault()
    onCopy?.(copyCode)
  }

  return (
    <div className="confirm-actions-row">
      <span className={`badge ${isPublic ? 'badge-in-progress' : 'badge-neutral'}`}>
        {templateVisibilityLabel(visibility)}
      </span>
      {canWrite && isAuthor && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => onToggleVisibility?.(nextVisibility)}
        >
          {isPublic ? 'Chuyển sang riêng tư' : 'Chuyển sang công khai'}
        </button>
      )}
      {canWrite && (
        <details>
          <summary>Sao chép mẫu</summary>
          <form onSubmit={submitCopy} className="intake-form" style={{ marginTop: '0.5rem' }}>
            <label htmlFor={`${id}-copy`}>
              {isAuthor ? 'Mã mẫu mới (bỏ trống để tạo phiên bản mới cùng mã)' : 'Mã mẫu bản sao mới (bắt buộc khi sao chép mẫu công khai của bác sĩ khác)'}
              <input
                id={`${id}-copy`}
                name="copy_code"
                maxLength={50}
                required={!isAuthor}
                value={copyCode}
                onChange={(e) => setCopyCode(e.target.value)}
                placeholder="VD: BA_MEDAY_BS_COPY"
              />
            </label>
            <button type="submit" disabled={busy}>Tạo bản sao nháp</button>
          </form>
        </details>
      )}
    </div>
  )
}

export function TemplatesPage() {
  const { session, signOut } = useSession()
  const id = useId()
  const canRead = Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'catalogs.read'))
  const canWrite = Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'catalogs.write'))
  const adminRole = isAdminRole(session?.user)
  const [revision, setRevision] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [code, setCode] = useState('')
  const [codeTouched, setCodeTouched] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState('PHAN_LOAI')
  const [visibility, setVisibility] = useState('RIENG_TU')
  const [version, setVersion] = useState('1')
  const [description, setDescription] = useState('')
  const [secTitle, setSecTitle] = useState('')
  const [secOrder, setSecOrder] = useState('1')
  const [qSectionId, setQSectionId] = useState('')
  const [qCode, setQCode] = useState('')
  const [qCodeTouched, setQCodeTouched] = useState(false)
  const createDisclosureRef = useRef(null)
  const [qContent, setQContent] = useState('')
  const [qType, setQType] = useState('CHU')
  const [qOrder, setQOrder] = useState('1')
  const [qRequired, setQRequired] = useState(true)
  const [qUnit, setQUnit] = useState('')
  const [qMin, setQMin] = useState('')
  const [qMax, setQMax] = useState('')
  const [qOptions, setQOptions] = useState('')
  const [qParentId, setQParentId] = useState('')
  const [qCondText, setQCondText] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmKey, setConfirmKey] = useState('')
  const [editTplOpen, setEditTplOpen] = useState(false)
  const [editTplName, setEditTplName] = useState('')
  const [editTplDesc, setEditTplDesc] = useState('')
  const [editTplVis, setEditTplVis] = useState('RIENG_TU')
  const [editSecId, setEditSecId] = useState('')
  const [editSecTitle, setEditSecTitle] = useState('')
  const [editSecOrder, setEditSecOrder] = useState('1')
  const [editSecDesc, setEditSecDesc] = useState('')
  const [editQId, setEditQId] = useState('')
  const [editQContent, setEditQContent] = useState('')
  const [editQOrder, setEditQOrder] = useState('1')
  const [editQRequired, setEditQRequired] = useState(true)
  const [editQUnit, setEditQUnit] = useState('')
  const [editQMin, setEditQMin] = useState('')
  const [editQMax, setEditQMax] = useState('')
  const [editQOptions, setEditQOptions] = useState('')
  const [editQParentId, setEditQParentId] = useState('')
  const [editQCondText, setEditQCondText] = useState('')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const controllerRef = useRef(null)
  const sessionRef = useRef(session)

  function selectTemplate(nextId) {
    setSelectedId(nextId)
    setSecTitle('')
    setSecOrder('1')
    setQSectionId('')
    setQCode('')
    setQContent('')
    setQOrder('1')
    setQUnit('')
    setQMin('')
    setQMax('')
    setQOptions('')
    setQParentId('')
    setQCondText('')
    setConfirmKey('')
    setEditTplOpen(false)
    setEditSecId('')
    setEditQId('')
    setActionError('')
  }

  useEffect(() => {
    sessionRef.current = session
  }, [session])

  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  const listState = useResource('/templates/all', { enabled: canRead, refreshKey: revision })
  const typesState = useResource('/templates/types', { enabled: canRead })
  const detailPath = selectedId ? `/templates/${encodeURIComponent(selectedId)}` : ''
  const detailState = useResource(detailPath, { enabled: Boolean(canRead && detailPath), refreshKey: revision })

  if (!canRead) return <section><h1>Biểu mẫu khám động</h1><p role="alert">Bạn không có quyền xem danh mục biểu mẫu.</p></section>

  const templates = Array.isArray(listState.data?.items) ? listState.data.items : []
  const rawTypes = Array.isArray(typesState.data?.items) ? typesState.data.items : [{ code: 'PHAN_LOAI', name: 'Phân loại bệnh án' }]
  const types = adminRole ? rawTypes.filter((t) => t.code !== 'BENH_AN') : rawTypes
  const actorId = String(session?.user?.staff_id || session?.user?.person_id || '')
  const canMutateTemplate = (typeCode, createdBy) => Boolean(
    canWrite && (typeCode !== 'BENH_AN' || (!adminRole && (!createdBy || String(createdBy) === actorId))),
  )
  const activeTemplate = detailState.data || null
  const isDraft = activeTemplate?.trang_thai === 'NHAP'
  const canEditActiveDraft = Boolean(
    activeTemplate && isDraft && canMutateTemplate(activeTemplate.loai_mau, activeTemplate.ma_nguoi_tao),
  )

  async function runMutation(path, method, data, successMessage, onDone) {
    if (busy || !session?.token) return
    const expectedSessionId = session.id
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const result = await requestApi(path, { method, token: session.token, signal: controller.signal, data })
      if (controller.signal.aborted || sessionRef.current?.id !== expectedSessionId) return
      setNotice(successMessage)
      setConfirmKey('')
      onDone?.(result)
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

  function submitTemplate(event) {
    event.preventDefault()
    let payload
    try {
      payload = buildTemplatePayload({ code, name, type, version, description, visibility })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation('/templates', 'POST', payload, 'Đã tạo biểu mẫu nháp mới.', (created) => {
      setCode('')
      setCodeTouched(false)
      setName('')
      setDescription('')
      if (createDisclosureRef.current) createDisclosureRef.current.open = false
      if (created?.id) selectTemplate(String(created.id))
    })
  }

  function handleToggleVisibility(tplId, nextVisibility) {
    runMutation(
      `/templates/${encodeURIComponent(tplId)}/visibility`,
      'PATCH',
      { visibility: nextVisibility },
      `Đã chuyển chế độ chia sẻ sang ${templateVisibilityLabel(nextVisibility)}.`,
    )
  }

  function handleCopyTemplate(tplId, rawCode) {
    let payload
    try {
      payload = buildTemplateCopyPayload({ code: rawCode })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation(
      `/templates/${encodeURIComponent(tplId)}/copy`,
      'POST',
      payload,
      'Đã sao chép mẫu bệnh án sang bản nháp mới.',
      (copied) => {
        const nextId = copied?.ma_mau ?? copied?.id
        if (nextId) selectTemplate(String(nextId))
      },
    )
  }

  function submitSection(event) {
    event.preventDefault()
    let payload
    try {
      payload = buildSectionPayload({ title: secTitle, order: secOrder })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation(`/templates/${encodeURIComponent(selectedId)}/sections`, 'POST', payload, 'Đã thêm phần mới vào biểu mẫu.', (created) => {
      setSecTitle('')
      setSecOrder(String(Number(secOrder || 1) + 1))
      const createdId = created?.ma_phan ?? created?.id
      if (createdId) setQSectionId(String(createdId))
    })
  }

  function submitQuestion(event) {
    event.preventDefault()
    if (!qSectionId) {
      setActionError('Vui lòng chọn phần chứa câu hỏi.')
      return
    }
    const validSections = Array.isArray(activeTemplate?.phan) ? activeTemplate.phan : []
    if (!validSections.some((section) => String(section.ma_phan) === String(qSectionId))) {
      setActionError('Phần câu hỏi đã chọn không thuộc biểu mẫu hiện tại.')
      return
    }
    let payload
    try {
      payload = buildQuestionPayload({
        code: qCode,
        content: qContent,
        type: qType,
        required: qRequired,
        order: qOrder,
        unit: qUnit,
        minValue: qMin,
        maxValue: qMax,
        optionsText: qOptions,
        parentQuestionId: qParentId,
        displayConditionText: qCondText,
      })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation(`/templates/sections/${encodeURIComponent(qSectionId)}/questions`, 'POST', payload, 'Đã thêm câu hỏi vào phần.', () => {
      setQCode('')
      setQCodeTouched(false)
      setQContent('')
      setQOptions('')
      setQParentId('')
      setQCondText('')
      setQOrder(String(Number(qOrder || 1) + 1))
    })
  }

  function openEditTemplate() {
    if (!activeTemplate) return
    setEditTplName(activeTemplate.ten_mau || '')
    setEditTplDesc(activeTemplate.mo_ta || '')
    setEditTplVis(activeTemplate.pham_vi_chia_se || 'RIENG_TU')
    setEditTplOpen(true)
  }

  function submitEditTemplate(event) {
    event.preventDefault()
    if (!activeTemplate) return
    let payload
    try {
      payload = buildTemplateUpdatePayload({
        name: editTplName,
        description: editTplDesc,
        visibility: activeTemplate.loai_mau === 'BENH_AN' && !adminRole ? editTplVis : undefined,
      })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation(`/templates/${encodeURIComponent(activeTemplate.ma_mau)}`, 'PUT', payload, 'Đã cập nhật thông tin biểu mẫu.', () => {
      setEditTplOpen(false)
    })
  }

  function openEditSection(section) {
    setEditSecId(String(section.ma_phan))
    setEditSecTitle(section.tieu_de || '')
    setEditSecOrder(String(section.thu_tu || 1))
    setEditSecDesc(section.mo_ta || '')
  }

  function submitEditSection(event) {
    event.preventDefault()
    if (!editSecId) return
    let payload
    try {
      payload = buildSectionUpdatePayload({ title: editSecTitle, order: editSecOrder, description: editSecDesc })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation(`/templates/sections/${encodeURIComponent(editSecId)}`, 'PUT', payload, 'Đã cập nhật phần câu hỏi.', () => {
      setEditSecId('')
    })
  }

  function openEditQuestion(q) {
    setEditQId(String(q.ma_cau_hoi))
    setEditQContent(q.noi_dung || '')
    setEditQOrder(String(q.thu_tu || 1))
    setEditQRequired(Boolean(q.bat_buoc))
    setEditQUnit(q.don_vi || '')
    const minVal = q.nho_nhat ?? q.gia_tri_nho_nhat
    const maxVal = q.lon_nhat ?? q.gia_tri_lon_nhat
    setEditQMin(minVal != null ? String(minVal) : '')
    setEditQMax(maxVal != null ? String(maxVal) : '')
    setEditQOptions(Array.isArray(q.lua_chon) ? q.lua_chon.map((o) => `${o.ma_code}|${o.noi_dung}`).join('\n') : '')
    const allQs = (activeTemplate?.phan || []).flatMap((s) => s.cau_hoi || [])
    const resolvedParent = q.ma_cau_hoi_cha
      ? String(q.ma_cau_hoi_cha)
      : (q.ma_code_cau_hoi_cha ? String(allQs.find((other) => other.ma_code === q.ma_code_cau_hoi_cha)?.ma_cau_hoi || '') : '')
    setEditQParentId(resolvedParent)
    setEditQCondText(q.dieu_kien_hien_thi ? JSON.stringify(q.dieu_kien_hien_thi) : '')
  }

  function submitEditQuestion(event, q) {
    event.preventDefault()
    let payload
    try {
      payload = buildQuestionUpdatePayload({
        type: q.loai,
        content: editQContent,
        required: editQRequired,
        order: editQOrder,
        unit: editQUnit,
        minValue: editQMin,
        maxValue: editQMax,
        optionsText: editQOptions,
        parentQuestionId: editQParentId,
        displayConditionText: editQParentId ? editQCondText : '',
      })
    } catch (err) {
      setActionError(err.message)
      return
    }
    runMutation(`/templates/questions/${encodeURIComponent(q.ma_cau_hoi)}`, 'PUT', payload, 'Đã cập nhật câu hỏi.', () => {
      setEditQId('')
    })
  }

  return <section>
    <h1>Biểu mẫu khám động</h1>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert" className="error">{actionError}</p>}

    {canWrite && (
      <details ref={createDisclosureRef} className="create-disclosure">
        <summary>+ Tạo biểu mẫu khám mới</summary>
        <form onSubmit={submitTemplate} className="intake-form" aria-busy={busy} noValidate>
          <fieldset disabled={busy}>
            <legend>Tạo biểu mẫu nháp mới</legend>
            <label htmlFor={`${id}-name`}>Tên biểu mẫu
              <input
                id={`${id}-name`}
                name="name"
                required
                maxLength={200}
                value={name}
                onChange={(e) => {
                  const nextName = e.target.value
                  setName(nextName)
                  if (!codeTouched) setCode(slugifyUpperCode(nextName))
                }}
                placeholder="VD: Phân loại mề đay đợt đầu"
              />
            </label>
            <label htmlFor={`${id}-code`}>Mã mẫu (tự sinh từ tên, có thể sửa — IN HOA)
              <input id={`${id}-code`} name="code_template" required maxLength={50} value={code} onChange={(e) => { setCodeTouched(true); setCode(e.target.value) }} placeholder="VD: PHAN_LOAI_V1" />
            </label>
            <label htmlFor={`${id}-type`}>Loại mẫu
              <select id={`${id}-type`} name="type" value={type} onChange={(e) => setType(e.target.value)}>
                {types.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </select>
            </label>
            {adminRole && types.length <= 1 && (
              <p className="field-hint">Quản trị viên quản lý biểu mẫu phân loại hệ thống; mẫu bệnh án chuyên khoa do bác sĩ tự tạo và chia sẻ.</p>
            )}
            {type === 'BENH_AN' && (
              <label htmlFor={`${id}-vis`}>Chế độ chia sẻ mẫu bệnh án
                <select id={`${id}-vis`} name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                  <option value="RIENG_TU">Riêng tư (chỉ bác sĩ tạo sử dụng)</option>
                  <option value="CONG_KHAI">Công khai (cho phép bác sĩ khác dùng &amp; sao chép khi phát hành)</option>
                </select>
              </label>
            )}
            <label htmlFor={`${id}-ver`}>Phiên bản
              <input id={`${id}-ver`} name="version" inputMode="numeric" value={version} onChange={(e) => setVersion(e.target.value.replace(/[^0-9]/g, ''))} required />
            </label>
            <label htmlFor={`${id}-desc`}>Mô tả (tùy chọn)
              <input id={`${id}-desc`} name="description" value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <button type="submit" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo biểu mẫu'}</button>
          </fieldset>
        </form>
      </details>
    )}

    <h2>Danh sách biểu mẫu</h2>
    <ResourceState {...listState} />
    {!listState.loading && !listState.error && (
      templates.length === 0 ? <p>Chưa có biểu mẫu nào trong hệ thống.</p> : (
        <ul className="card-list">
          {templates.map((tpl) => (
            <li key={tpl.id}>
              <div>
                <strong>{tpl.name}</strong> ({tpl.code} · v{tpl.version} · {formatEnumDisplay(null, tpl.type)}) — <span className={`badge ${tpl.status === 'NHAP' ? 'badge-draft' : tpl.status === 'NGUNG_DUNG' ? 'badge-cancelled' : 'badge-completed'}`}>{templateStatusLabel(tpl.status)}</span>
              </div>
              <div className="confirm-actions-row">
                <button type="button" className="secondary" onClick={() => selectTemplate(String(tpl.id))}>Xem cấu trúc</button>
                <TemplateShareCopyActions
                  template={tpl}
                  isAuthor={String(tpl.created_by || '') === String(session?.user?.staff_id || session?.user?.person_id || '')}
                  canWrite={canWrite && !adminRole}
                  busy={busy}
                  onToggleVisibility={(nextVis) => handleToggleVisibility(tpl.id, nextVis)}
                  onCopy={(copyCode) => handleCopyTemplate(tpl.id, copyCode)}
                />
                {canMutateTemplate(tpl.type, tpl.created_by) && tpl.status === 'NHAP' && <>
                  {confirmKey === `pub:${tpl.id}` ? (() => {
                    const replaced = findTemplatesReplacedByPublish(tpl, templates)
                    return (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                        {replaced.length > 0 && (
                          <span role="alert" className="emr-alert emr-alert--warn" style={{ margin: 0, padding: '0.3rem 0.55rem', fontSize: '0.8rem' }}>
                            Lưu ý: Phát hành mẫu này sẽ tự động chuyển mẫu đang dùng sau sang Ngừng sử dụng:{' '}
                            <strong>{replaced.map((r) => `${r.code} v${r.version}`).join(', ')}</strong>.
                          </span>
                        )}
                        <button type="button" disabled={busy} onClick={() => runMutation(`/templates/${encodeURIComponent(tpl.id)}/publish`, 'POST', {}, `Đã phát hành mẫu ${tpl.code} v${tpl.version}.`)}>Xác nhận phát hành</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Hủy</button>
                      </div>
                    )
                  })() : (
                    <button type="button" disabled={busy} onClick={() => setConfirmKey(`pub:${tpl.id}`)}>Phát hành</button>
                  )}
                  {confirmKey === `del-tpl:${tpl.id}` ? (
                    <>
                      <button type="button" className="danger" disabled={busy} onClick={() => runMutation(`/templates/${encodeURIComponent(tpl.id)}`, 'DELETE', undefined, `Đã xóa bản nháp ${tpl.code}.`, () => { if (selectedId === String(tpl.id)) selectTemplate('') })}>Xác nhận xóa nháp</button>
                      <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Hủy</button>
                    </>
                  ) : (
                    <button type="button" className="danger-outline" disabled={busy} onClick={() => setConfirmKey(`del-tpl:${tpl.id}`)}>Xóa nháp</button>
                  )}
                </>}
                {canMutateTemplate(tpl.type, tpl.created_by) && tpl.status === 'DANG_DUNG' && (
                  confirmKey === `retire:${tpl.id}` ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                      {tpl.type === 'PHAN_LOAI' && (
                        <span role="alert" className="emr-alert emr-alert--warn" style={{ margin: 0, padding: '0.3rem 0.55rem', fontSize: '0.8rem' }}>
                          Cảnh báo: Ngừng sử dụng mẫu phân loại đang hoạt động có thể làm gián đoạn gợi ý phân loại cho tới khi phát hành mẫu thay thế.
                        </span>
                      )}
                      <button type="button" className="danger" disabled={busy} onClick={() => runMutation(`/templates/${encodeURIComponent(tpl.id)}/retire`, 'POST', {}, `Đã ngừng sử dụng mẫu ${tpl.code} v${tpl.version}.`)}>Xác nhận ngừng sử dụng</button>
                      <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Hủy</button>
                    </div>
                  ) : (
                    <button type="button" className="danger-outline" disabled={busy} onClick={() => setConfirmKey(`retire:${tpl.id}`)}>Ngừng sử dụng</button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      )
    )}

    {selectedId && (
      <section>
        <h2>Cấu trúc biểu mẫu #{selectedId}</h2>
        <ResourceState {...detailState} />
        {activeTemplate && <>
          <div className="confirm-actions-row">
            <p style={{ margin: 0 }}><strong>{activeTemplate.ten_mau}</strong> ({activeTemplate.ma_code} · v{activeTemplate.phien_ban}) — {templateStatusLabel(activeTemplate.trang_thai)}</p>
            {canEditActiveDraft && !editTplOpen && (
              <button type="button" className="secondary" disabled={busy} onClick={openEditTemplate}>Sửa thông tin mẫu</button>
            )}
          </div>
          {canWrite && isDraft && !canEditActiveDraft && (
            <p role="status">Biểu mẫu bệnh án nháp này thuộc tác giả khác nên bạn chỉ có thể xem cấu trúc.</p>
          )}
          {canEditActiveDraft && editTplOpen && (
            <form onSubmit={submitEditTemplate} className="intake-form" aria-busy={busy}>
              <fieldset disabled={busy}>
                <legend>Sửa biểu mẫu nháp</legend>
                <label htmlFor={`${id}-etpl-name`}>Tên biểu mẫu
                  <input id={`${id}-etpl-name`} required maxLength={200} value={editTplName} onChange={(e) => setEditTplName(e.target.value)} />
                </label>
                <label htmlFor={`${id}-etpl-desc`}>Mô tả
                  <input id={`${id}-etpl-desc`} value={editTplDesc} onChange={(e) => setEditTplDesc(e.target.value)} />
                </label>
                {activeTemplate.loai_mau === 'BENH_AN' && !adminRole && (
                  <label htmlFor={`${id}-etpl-vis`}>Chế độ chia sẻ
                    <select id={`${id}-etpl-vis`} value={editTplVis} onChange={(e) => setEditTplVis(e.target.value)}>
                      <option value="RIENG_TU">Riêng tư</option>
                      <option value="CONG_KHAI">Công khai</option>
                    </select>
                  </label>
                )}
                <div className="confirm-actions-row">
                  <button type="submit" disabled={busy}>Lưu thông tin mẫu</button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => setEditTplOpen(false)}>Hủy</button>
                </div>
              </fieldset>
            </form>
          )}
          {!isDraft && <p role="status">Biểu mẫu này đã phát hành hoặc ngừng dùng nên không thể sửa cấu trúc. Hãy tạo phiên bản mới nếu cần điều chỉnh.</p>}
          <TemplateLivePreview key={`preview-${activeTemplate.ma_mau}-${revision}`} template={activeTemplate} />

          {(activeTemplate.phan || []).length === 0 ? <p>Biểu mẫu chưa có phần câu hỏi nào.</p> : (
            (activeTemplate.phan || []).map((section) => (
              <div key={section.ma_phan}>
                <h3>
                  {section.tieu_de}
                  {canEditActiveDraft && (
                    <> {' '}
                      <button type="button" className="secondary" disabled={busy} onClick={() => openEditSection(section)}>Sửa phần</button>{' '}
                      {confirmKey === `del-sec:${section.ma_phan}` ? (
                        <>
                          <button type="button" className="danger" disabled={busy} onClick={() => runMutation(`/templates/sections/${encodeURIComponent(section.ma_phan)}`, 'DELETE', undefined, 'Đã xóa phần.', () => { if (String(qSectionId) === String(section.ma_phan)) setQSectionId('') })}>Xác nhận xóa phần</button>{' '}
                          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Hủy</button>
                        </>
                      ) : (
                        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey(`del-sec:${section.ma_phan}`)}>Xóa phần</button>
                      )}
                    </>
                  )}
                </h3>
                {canEditActiveDraft && editSecId === String(section.ma_phan) && (
                  <form onSubmit={submitEditSection} className="intake-form" aria-busy={busy}>
                    <fieldset disabled={busy}>
                      <legend>Sửa phần #{section.ma_phan}</legend>
                      <label htmlFor={`${id}-esec-title`}>Tiêu đề phần
                        <input id={`${id}-esec-title`} required maxLength={200} value={editSecTitle} onChange={(e) => setEditSecTitle(e.target.value)} />
                      </label>
                      <label htmlFor={`${id}-esec-order`}>Thứ tự
                        <input id={`${id}-esec-order`} inputMode="numeric" required value={editSecOrder} onChange={(e) => setEditSecOrder(e.target.value.replace(/[^0-9]/g, ''))} />
                      </label>
                      <label htmlFor={`${id}-esec-desc`}>Mô tả (tùy chọn)
                        <input id={`${id}-esec-desc`} value={editSecDesc} onChange={(e) => setEditSecDesc(e.target.value)} />
                      </label>
                      <div className="confirm-actions-row">
                        <button type="submit" disabled={busy}>Lưu phần</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => setEditSecId('')}>Hủy</button>
                      </div>
                    </fieldset>
                  </form>
                )}
                <ul className="card-list">
                  {(section.cau_hoi || []).map((q) => (
                    <li key={q.ma_cau_hoi}>
                      <div>
                        <strong>{q.ma_code}</strong>: {q.noi_dung} ({questionTypeLabel(q.loai)}{q.bat_buoc ? ', bắt buộc' : ''})
                        {(q.lua_chon || []).length > 0 && <span> — Lựa chọn: {q.lua_chon.map((opt) => `${opt.ma_code} (${opt.noi_dung})`).join(', ')}</span>}
                      </div>
                      {canEditActiveDraft && (
                        <>
                          <div className="confirm-actions-row">
                            <button type="button" className="secondary" disabled={busy} onClick={() => openEditQuestion(q)}>Sửa câu hỏi</button>
                            {confirmKey === `del-q:${q.ma_cau_hoi}` ? (
                              <>
                                <button type="button" className="danger" disabled={busy} onClick={() => runMutation(`/templates/questions/${encodeURIComponent(q.ma_cau_hoi)}`, 'DELETE', undefined, 'Đã xóa câu hỏi.')}>Xác nhận xóa</button>
                                <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey('')}>Hủy</button>
                              </>
                            ) : (
                              <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmKey(`del-q:${q.ma_cau_hoi}`)}>Xóa câu hỏi</button>
                            )}
                          </div>
                          {editQId === String(q.ma_cau_hoi) && (
                            <form onSubmit={(event) => submitEditQuestion(event, q)} className="intake-form" aria-busy={busy}>
                              <fieldset disabled={busy}>
                                <legend>Sửa câu hỏi {q.ma_code}</legend>
                                <label htmlFor={`${id}-eq-content-${q.ma_cau_hoi}`}>Nội dung câu hỏi
                                  <input id={`${id}-eq-content-${q.ma_cau_hoi}`} required value={editQContent} onChange={(e) => setEditQContent(e.target.value)} />
                                </label>
                                <label htmlFor={`${id}-eq-order-${q.ma_cau_hoi}`}>Thứ tự
                                  <input id={`${id}-eq-order-${q.ma_cau_hoi}`} inputMode="numeric" required value={editQOrder} onChange={(e) => setEditQOrder(e.target.value.replace(/[^0-9]/g, ''))} />
                                </label>
                                <label htmlFor={`${id}-eq-req-${q.ma_cau_hoi}`}>
                                  <input id={`${id}-eq-req-${q.ma_cau_hoi}`} type="checkbox" checked={editQRequired} onChange={(e) => setEditQRequired(e.target.checked)} /> Bắt buộc trả lời
                                </label>
                                {q.loai === 'SO' && <>
                                  <label htmlFor={`${id}-eq-unit-${q.ma_cau_hoi}`}>Đơn vị<input id={`${id}-eq-unit-${q.ma_cau_hoi}`} value={editQUnit} onChange={(e) => setEditQUnit(e.target.value)} /></label>
                                  <label htmlFor={`${id}-eq-min-${q.ma_cau_hoi}`}>Nhỏ nhất<input id={`${id}-eq-min-${q.ma_cau_hoi}`} value={editQMin} onChange={(e) => setEditQMin(e.target.value)} /></label>
                                  <label htmlFor={`${id}-eq-max-${q.ma_cau_hoi}`}>Lớn nhất<input id={`${id}-eq-max-${q.ma_cau_hoi}`} value={editQMax} onChange={(e) => setEditQMax(e.target.value)} /></label>
                                </>}
                                {(q.loai === 'CHON_MOT' || q.loai === 'CHON_NHIEU') && (
                                  <label htmlFor={`${id}-eq-opts-${q.ma_cau_hoi}`}>Danh sách lựa chọn (MA_CODE|Nội dung)
                                    <textarea id={`${id}-eq-opts-${q.ma_cau_hoi}`} rows={3} value={editQOptions} onChange={(e) => setEditQOptions(e.target.value)} />
                                  </label>
                                )}
                                <label htmlFor={`${id}-eq-parent-${q.ma_cau_hoi}`}>Câu hỏi cha (tùy chọn)
                                  <select
                                    id={`${id}-eq-parent-${q.ma_cau_hoi}`}
                                    value={editQParentId}
                                    onChange={(e) => {
                                      const nextParent = e.target.value
                                      setEditQParentId(nextParent)
                                      if (!nextParent) setEditQCondText('')
                                    }}
                                  >
                                    <option value="">Không phụ thuộc</option>
                                    {(activeTemplate.phan || []).flatMap((s) => s.cau_hoi || []).filter((other) => String(other.ma_cau_hoi) !== String(q.ma_cau_hoi)).map((other) => (
                                      <option key={other.ma_cau_hoi} value={other.ma_cau_hoi}>{other.ma_code} · {other.noi_dung}</option>
                                    ))}
                                  </select>
                                </label>
                                {editQParentId && (
                                  <label htmlFor={`${id}-eq-cond-${q.ma_cau_hoi}`}>Điều kiện hiển thị JSON
                                    <input id={`${id}-eq-cond-${q.ma_cau_hoi}`} value={editQCondText} onChange={(e) => setEditQCondText(e.target.value)} />
                                  </label>
                                )}
                                <div className="confirm-actions-row">
                                  <button type="submit" disabled={busy}>Lưu câu hỏi</button>
                                  <button type="button" className="secondary" disabled={busy} onClick={() => setEditQId('')}>Hủy</button>
                                </div>
                              </fieldset>
                            </form>
                          )}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}

          {canEditActiveDraft && <>
            <form onSubmit={submitSection} className="intake-form" aria-busy={busy}>
              <fieldset disabled={busy}>
                <legend>Thêm phần vào biểu mẫu</legend>
                <label htmlFor={`${id}-stitle`}>Tiêu đề phần
                  <input id={`${id}-stitle`} required maxLength={200} value={secTitle} onChange={(e) => setSecTitle(e.target.value)} />
                </label>
                <label htmlFor={`${id}-sorder`}>Thứ tự
                  <input id={`${id}-sorder`} inputMode="numeric" required value={secOrder} onChange={(e) => setSecOrder(e.target.value.replace(/[^0-9]/g, ''))} />
                </label>
                <button type="submit" disabled={busy}>Thêm phần</button>
              </fieldset>
            </form>

            {(activeTemplate.phan || []).length > 0 && (
              <form onSubmit={submitQuestion} className="intake-form" aria-busy={busy}>
                <fieldset disabled={busy}>
                  <legend>Thêm câu hỏi</legend>
                  <label htmlFor={`${id}-qsec`}>Thuộc phần
                    <select id={`${id}-qsec`} value={qSectionId} onChange={(e) => setQSectionId(e.target.value)} required>
                      <option value="">-- Chọn phần --</option>
                      {(activeTemplate.phan || []).map((s) => <option key={s.ma_phan} value={s.ma_phan}>{s.tieu_de}</option>)}
                    </select>
                  </label>
                  <label htmlFor={`${id}-qcontent`}>Nội dung câu hỏi
                    <input
                      id={`${id}-qcontent`}
                      required
                      value={qContent}
                      onChange={(e) => {
                        const nextContent = e.target.value
                        setQContent(nextContent)
                        if (!qCodeTouched) setQCode(slugifyUpperCode(nextContent))
                      }}
                      placeholder="VD: Thời gian xuất hiện (tuần)"
                    />
                  </label>
                  <label htmlFor={`${id}-qcode`}>Mã câu hỏi (tự sinh từ nội dung — IN HOA)
                    <input id={`${id}-qcode`} required maxLength={50} value={qCode} onChange={(e) => { setQCodeTouched(true); setQCode(e.target.value) }} placeholder="VD: THOI_GIAN_TUAN" />
                  </label>
                  <label htmlFor={`${id}-qtype`}>Loại câu hỏi
                    <select id={`${id}-qtype`} value={qType} onChange={(e) => setQType(e.target.value)}>
                      {QUESTION_TYPES.map(([codeOpt, labelOpt]) => <option key={codeOpt} value={codeOpt}>{labelOpt}</option>)}
                    </select>
                  </label>
                  <label htmlFor={`${id}-qorder`}>Thứ tự
                    <input id={`${id}-qorder`} inputMode="numeric" required value={qOrder} onChange={(e) => setQOrder(e.target.value.replace(/[^0-9]/g, ''))} />
                  </label>
                  <label htmlFor={`${id}-qreq`}>
                    <input id={`${id}-qreq`} type="checkbox" checked={qRequired} onChange={(e) => setQRequired(e.target.checked)} /> Bắt buộc trả lời
                  </label>
                  {qType === 'SO' && <>
                    <label htmlFor={`${id}-qunit`}>Đơn vị (tùy chọn)<input id={`${id}-qunit`} value={qUnit} onChange={(e) => setQUnit(e.target.value)} /></label>
                    <label htmlFor={`${id}-qmin`}>Nhỏ nhất (tùy chọn)<input id={`${id}-qmin`} value={qMin} onChange={(e) => setQMin(e.target.value)} /></label>
                    <label htmlFor={`${id}-qmax`}>Lớn nhất (tùy chọn)<input id={`${id}-qmax`} value={qMax} onChange={(e) => setQMax(e.target.value)} /></label>
                  </>}
                  {(qType === 'CHON_MOT' || qType === 'CHON_NHIEU') && (
                    <label htmlFor={`${id}-qopts`}>Danh sách lựa chọn (mỗi dòng dạng MA_CODE|Nội dung)
                      <textarea id={`${id}-qopts`} rows={4} value={qOptions} onChange={(e) => setQOptions(e.target.value)} placeholder={'SAN_PHU|Sẩn phù\nPHU_MACH|Phù mạch'} />
                    </label>
                  )}
                  <label htmlFor={`${id}-qparent`}>Câu hỏi cha cho hiển thị có điều kiện (tùy chọn)
                    <select id={`${id}-qparent`} value={qParentId} onChange={(e) => setQParentId(e.target.value)}>
                      <option value="">Không phụ thuộc câu hỏi cha</option>
                      {(activeTemplate.phan || []).flatMap((s) => s.cau_hoi || []).map((q) => (
                        <option key={q.ma_cau_hoi} value={q.ma_cau_hoi}>{q.ma_code} · {q.noi_dung}</option>
                      ))}
                    </select>
                  </label>
                  {qParentId && (
                    <label htmlFor={`${id}-qcond`}>Điều kiện hiển thị JSON (VD: {`{"equals":"true"}`} hoặc {`{"in":["SAN_PHU"]}`})
                      <input id={`${id}-qcond`} value={qCondText} onChange={(e) => setQCondText(e.target.value)} placeholder='{"equals":"true"}' />
                    </label>
                  )}
                  <button type="submit" disabled={busy}>Thêm câu hỏi</button>
                </fieldset>
              </form>
            )}
          </>}
        </>}
      </section>
    )}
  </section>
}
