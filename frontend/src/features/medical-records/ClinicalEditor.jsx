import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { inputValue, changedFields } from './clinical-form.js'
import { useMutation } from '../../shared/use-mutation.js'
import { useId, useState } from 'react'
import { useResource } from '../../shared/use-resource.js'
import { RoomPicker } from '../../shared/ui/CatalogPickers.jsx'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { todayInVietnam } from '../patient-portal/portal.js'
import { editorFields } from './editor-fields.js'

export function FixedFields({ table, initial = {}, prefix = '' }) {
  const id = useId()
  return <>{Object.entries(editorFields[table]).map(([field, rule]) => {
    const name = `${prefix}${field}`, inputId = `${id}-${name}`, value = inputValue(initial[field], rule)
    return <label key={field} htmlFor={inputId}>{rule.label}
      {rule.options || rule.type === 'boolean'
        ? <select id={inputId} name={name} defaultValue={value}><option value="">Chưa ghi nhận</option>
          {(rule.options || ['true', 'false']).map((option) => <option key={option} value={option}>{rule.type === 'boolean' ? option === 'true' ? 'Có' : 'Không' : formatEnumDisplay(field, option)}</option>)}
        </select>
        : rule.type === 'text'
          ? <textarea id={inputId} name={name} defaultValue={value} maxLength={rule.maxLength || 8000} rows={2} />
          : <input id={inputId} name={name} defaultValue={value} type={rule.type === 'date' ? 'date' : rule.type === 'integer' ? 'number' : 'text'}
            step={rule.type === 'integer' ? 1 : undefined} min={rule.type === 'integer' ? rule.min : undefined} max={rule.type === 'integer' ? rule.max : undefined}
            inputMode={['integer', 'decimal'].includes(rule.type) ? 'decimal' : undefined} maxLength={80}
            placeholder={rule.type === 'interval' ? 'P1D = 1 ngày; PT2H = 2 giờ' : rule.type === 'timestamp' ? '2026-11-07T09:00:00+07:00' : undefined} />}
    </label>
  })}</>
}
export function ContentEditor({ title, path, groups, reload, recovery = null, readbackPath = null, expectedIdField = null, expectedId = null }) {
  const [localError, setLocalError] = useState('')
  const mutation = useMutation(path, 'PATCH', reload, { recovery, kind: 'update' })
  function submit(event) {
    event.preventDefault()
    if (mutation.pending || mutation.requiresReadback) return
    const form = new FormData(event.currentTarget)
    let data
    try { data = Object.fromEntries(groups.map((group) => [group.key, changedFields(form, `${group.key}.`, editorFields[group.table], group.initial)])) }
    catch (failure) { setLocalError(failure.message); return }
    if (!Object.values(data).some((value) => Object.keys(value).length)) { setLocalError('Chưa có thay đổi để lưu.'); return }
    setLocalError('')
    mutation.save(data)
  }
  const readbackConfig = {
    ...(readbackPath ? { path: readbackPath } : {}),
    ...(expectedIdField && expectedId != null ? { expectedIdField, expectedId } : {}),
    mode: 'update',
  }
  return <details><summary>{title}</summary><form className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
    <p>Chỉ lưu những trường đã thay đổi. Để trống sẽ xóa nội dung trường đó. Lựa chọn Có/Khác cần chi tiết tương ứng; khi đổi sang Không/Chưa ghi nhận, hãy xóa chi tiết cũ.</p>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}>
      {groups.map((group) => <fieldset key={group.key}><legend>{group.label}</legend><FixedFields key={JSON.stringify(group.initial || {})} table={group.table} prefix={`${group.key}.`} initial={group.initial} /></fieldset>)}
      <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu nội dung'}</button>
    </fieldset>
    {localError && <p role="alert">{localError}</p>}
    <MutationStatus mutation={mutation} reload={reload} readback={readbackConfig} />
  </form></details>
}
export function VisitCreateForm({ recordPath, patientPath, reload, onCreated, recovery }) {
  const { session } = useSession()
  const [recordType, setRecordType] = useState('CAP')
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const isCustomType = Boolean(patientPath && recordType === 'TUY_CHINH')
  const canCatalogs = Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'catalogs.read'))
  const templatesState = useResource('/templates?type=BENH_AN&status=DANG_DUNG', {
    enabled: Boolean(patientPath && isCustomType && canCatalogs),
  })
  const templates = Array.isArray(templatesState.data?.items) ? templatesState.data.items : []
  const patientIdMatch = patientPath ? /^\/patients\/([^/]+)$/.exec(patientPath)?.[1] : null
  const patientId = patientIdMatch ? decodeURIComponent(patientIdMatch) : null
  const targetPath = isCustomType ? '/medical_records' : (patientPath ? `${patientPath}/intakes` : `${recordPath}/visits`)
  const mutation = useMutation(targetPath, 'POST', (data) => {
    const normalized = data?.medical_record_id && !data?.record_id
      ? { ...data, record_id: data.medical_record_id }
      : data
    const saved = onCreated || reload
    saved?.(normalized)
  }, {
    recovery,
    kind: 'create',
    validateResponse: (data) => {
      const value = isCustomType ? data?.medical_record_id : (patientPath ? data?.record_id : data?.visit_id)
      return typeof value === 'string' && /^[1-9]\d*$/.test(value)
    },
  })
  const id = useId()
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const room = String(form.get('room') || '').trim() || null
    if (isCustomType && patientId) {
      const templateId = String(form.get('template_id') || selectedTemplateId || '').trim()
      if (!templateId) return
      mutation.save({
        patient_id: patientId,
        template_id: templateId,
        ...(room ? { room_id: room } : {}),
      })
      return
    }
    const visit = { ngay_kham: form.get('date'), ma_phong_kham: room }
    mutation.save(patientPath ? { record: { loai_benh_an: form.get('type') }, visit } : visit)
  }
  const readback = isCustomType
    ? { path: `${patientPath}/medical-records`, paginated: true, mode: 'create', idField: 'ma_ho_so', columns: [['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại'], ['trang_thai', 'Trạng thái']] }
    : (patientPath
      ? { path: `${patientPath}/medical-records`, paginated: true, mode: 'create', idField: 'ma_ho_so', columns: [['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại'], ['trang_thai', 'Trạng thái']] }
      : { path: `${recordPath}/visits`, paginated: true, mode: 'create', idField: 'ma_phien_kham', columns: [['ma_phien_kham', 'Mã phiên'], ['ngay_kham', 'Ngày khám'], ['lan_kham_thu', 'Lần khám']] })
  return <details><summary>{patientPath ? 'Tạo hồ sơ mới cho bệnh nhân này' : 'Tạo phiên tái khám'}</summary>
    <form key={mutation.recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        {patientPath && (
          <label htmlFor={`${id}-type`}>Loại bệnh án
            <select id={`${id}-type`} name="type" required value={recordType} onChange={(e) => setRecordType(e.target.value)}>
              <option value="CAP">Mề đay cấp</option>
              <option value="MAN">Mề đay mạn</option>
              <option value="TUY_CHINH">Bệnh án theo mẫu tùy chỉnh (TUY_CHINH)</option>
            </select>
          </label>
        )}
        {isCustomType ? (
          <label htmlFor={`${id}-tpl`}>Chọn mẫu bệnh án đang phát hành
            <select id={`${id}-tpl`} name="template_id" required value={selectedTemplateId} onChange={(e) => setSelectedTemplateId(e.target.value)}>
              <option value="" disabled>-- Chọn mẫu bệnh án --</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>{tpl.name} ({tpl.code} · v{tpl.version})</option>
              ))}
            </select>
          </label>
        ) : (
          <label htmlFor={`${id}-date`}>Ngày khám<input id={`${id}-date`} name="date" type="date" defaultValue={todayInVietnam()} required /></label>
        )}
        <RoomPicker id={`${id}-room`} name="room" />
        <p>Bác sĩ được lấy từ tài khoản hiện tại; phòng phải thuộc cùng chi nhánh. Chỉ thao tác trên bệnh nhân/hồ sơ đã được phân công.</p>
        <button type="submit">{mutation.pending ? 'Đang tạo…' : 'Tạo và đọc lại hồ sơ'}</button>
      </fieldset><MutationStatus mutation={mutation} reload={reload} readback={readback} />
    </form>
  </details>
}
const sectionTables = { 'personal-history': 'tiensubanthan', 'previous-episodes': 'benhsucacdotbenhtruoc', 'allergy-context': 'hoancanhkhoiphatdiung', infections: 'tinhtrangnhiemtrung' }
export function HistoryEditor({ path, section, onSaved }) {
  const state = useResource(`${path}?page=1&limit=1`)
  if (state.loading || state.error) return <ResourceState {...state} />
  async function handleReload({ signal } = {}) {
    const data = await state.refetch({ signal })
    onSaved?.()
    return data
  }
  return <HistoryForm path={path} table={sectionTables[section.path]} initial={state.data?.items?.[0] || {}} reload={handleReload} />
}
function HistoryForm({ path, table, initial, reload }) {
  const mutation = useMutation(path, 'PATCH', reload, { kind: 'update' })
  const [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    let data
    try { data = changedFields(new FormData(event.currentTarget), '', editorFields[table], initial) }
    catch (failure) { setError(failure.message); return }
    if (!Object.keys(data).length) { setError('Chưa có thay đổi để lưu.'); return }
    setError(''); mutation.save(data)
  }
  return <form className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Cập nhật dữ liệu đã ghi nhận</legend><FixedFields key={JSON.stringify(initial)} table={table} initial={initial} /><button type="submit">Lưu thông tin</button></fieldset>
    {error && <p role="alert">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={{ mode: 'update', requireItemsArray: true }} />
  </form>
}
export { MutationStatus }
