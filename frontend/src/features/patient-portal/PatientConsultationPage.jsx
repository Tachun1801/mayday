import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useResource } from '../../shared/use-resource.js'
import { FieldDetails, ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { ClassificationAssistant } from '../forms/ClassificationAssistant.jsx'
import { useSession } from '../auth/context.js'
import {
  PERSONAL_HISTORY_GROUPS,
  buildConsultationPatchPayload,
  buildConsultationPayload,
} from './portal.js'

function SelfReportFields({ id, includeType = false, initialRecord = {}, initialHistory = {}, snapshot = {}, selectedType = '', onTypeChange = null }) {
  const val = (key, fallback = '') => {
    if (snapshot && snapshot[key] !== undefined) return String(snapshot[key] ?? '')
    return fallback == null ? '' : String(fallback)
  }
  const [familyChoice, setFamilyChoice] = useState(() => val('tien_su_gia_dinh', initialRecord?.tien_su_gia_dinh))
  const [familyDetail, setFamilyDetail] = useState(() => val('tien_su_gia_dinh_ghi_ro', initialRecord?.tien_su_gia_dinh_ghi_ro))
  const [historyFlags, setHistoryFlags] = useState(() => {
    const init = {}
    for (const [suffix] of PERSONAL_HISTORY_GROUPS) {
      const flagKey = `tien_su_${suffix}`
      const initialFlag = initialHistory?.[flagKey]
      init[flagKey] = val(flagKey, initialFlag === true ? 'true' : initialFlag === false ? 'false' : '')
    }
    return init
  })
  const [historyDetails, setHistoryDetails] = useState(() => {
    const init = {}
    for (const [suffix] of PERSONAL_HISTORY_GROUPS) {
      const detailKey = `tien_su_${suffix}_ghi_ro`
      init[detailKey] = val(detailKey, initialHistory?.[detailKey])
    }
    return init
  })

  const controlledTypeValue = selectedType || val('loai_benh_an', '')
  return <>
    {includeType && (
      <label htmlFor={`${id}-type`}>Mẫu khai báo ban đầu (bác sĩ sẽ kết luận chính thức khi khám)
        <select
          id={`${id}-type`}
          name="loai_benh_an"
          required
          value={controlledTypeValue}
          onChange={(e) => onTypeChange?.(e.target.value)}
        >
          <option value="" disabled>Chọn mẫu cấp hoặc mạn</option>
          <option value="CAP">Mề đay cấp tính (dưới 6 tuần)</option>
          <option value="MAN">Mề đay mạn tính (từ 6 tuần trở lên)</option>
        </select>
      </label>
    )}
    <label htmlFor={`${id}-duration`}>Thời gian khởi phát (tuần)
      <input
        id={`${id}-duration`}
        name="thoi_gian_khoi_phat_tuan"
        inputMode="decimal"
        maxLength={20}
        defaultValue={val('thoi_gian_khoi_phat_tuan', initialRecord?.thoi_gian_khoi_phat_tuan)}
        placeholder="Ví dụ: 1.5 hoặc 6"
      />
    </label>
    <label htmlFor={`${id}-family`}>Tiền sử gia đình
      <select
        id={`${id}-family`}
        name="tien_su_gia_dinh"
        value={familyChoice}
        onChange={(e) => {
          const next = e.target.value
          setFamilyChoice(next)
          if (next !== 'Co') setFamilyDetail('')
        }}
      >
        <option value="">Chưa ghi nhận</option>
        <option value="Co">Có</option>
        <option value="Khong">Không</option>
        <option value="Khong ro">Không rõ</option>
      </select>
    </label>
    <label htmlFor={`${id}-family-detail`} hidden={familyChoice !== 'Co'}>Chi tiết tiền sử gia đình{familyChoice === 'Co' ? ' *' : ''}
      <textarea
        id={`${id}-family-detail`}
        name="tien_su_gia_dinh_ghi_ro"
        rows={2}
        maxLength={8000}
        required={familyChoice === 'Co'}
        value={familyDetail}
        onInvalid={(e) => e.currentTarget.setCustomValidity('Vui lòng ghi rõ chi tiết tiền sử gia đình khi đã chọn Có.')}
        onInput={(e) => e.currentTarget.setCustomValidity('')}
        onChange={(e) => setFamilyDetail(e.target.value)}
        placeholder="VD: Bố/mẹ từng bị mề đay mạn tính hoặc dị ứng..."
      />
    </label>
    <label htmlFor={`${id}-treated`}>Đã điều trị trước lần khám này
      <select
        id={`${id}-treated`}
        name="da_dieu_tri_truoc_kham"
        defaultValue={val(
          'da_dieu_tri_truoc_kham',
          initialRecord?.da_dieu_tri_truoc_kham === true
            ? 'true'
            : initialRecord?.da_dieu_tri_truoc_kham === false
              ? 'false'
              : '',
        )}
      >
        <option value="">Chưa ghi nhận</option>
        <option value="true">Có</option>
        <option value="false">Không</option>
      </select>
    </label>
    <fieldset>
      <legend>Tiền sử bản thân</legend>
      {PERSONAL_HISTORY_GROUPS.map(([suffix, label]) => {
        const flagKey = `tien_su_${suffix}`
        const detailKey = `tien_su_${suffix}_ghi_ro`
        const currentFlag = historyFlags[flagKey] ?? ''
        return <div key={suffix} className="history-pair">
          <label htmlFor={`${id}-${flagKey}`}>{label}
            <select
              id={`${id}-${flagKey}`}
              name={flagKey}
              value={currentFlag}
              onChange={(e) => {
                const next = e.target.value
                setHistoryFlags((prev) => ({ ...prev, [flagKey]: next }))
                if (next !== 'true') {
                  setHistoryDetails((prev) => ({ ...prev, [detailKey]: '' }))
                }
              }}
            >
              <option value="">Chưa ghi nhận</option>
              <option value="true">Có</option>
              <option value="false">Không</option>
            </select>
          </label>
          <label htmlFor={`${id}-${detailKey}`} hidden={currentFlag !== 'true'}>Chi tiết {label.toLowerCase()}{currentFlag === 'true' ? ' *' : ''}
            <input
              id={`${id}-${detailKey}`}
              name={detailKey}
              maxLength={2000}
              required={currentFlag === 'true'}
              value={historyDetails[detailKey] ?? ''}
              onInvalid={(e) => e.currentTarget.setCustomValidity(`Vui lòng nhập chi tiết ${label.toLowerCase()} khi đã chọn Có.`)}
              onInput={(e) => e.currentTarget.setCustomValidity('')}
              onChange={(e) => setHistoryDetails((prev) => ({ ...prev, [detailKey]: e.target.value }))}
              placeholder={`Ghi rõ ${label.toLowerCase()}...`}
            />
          </label>
        </div>
      })}
    </fieldset>
  </>
}

export function PatientConsultationPage() {
  const id = useId()
  const navigate = useNavigate()
  const { session } = useSession()
  const patientId = session?.user?.patient_id
  const recovery = useMutationRecovery('patient-consultations').forKey('create')
  const [localError, setLocalError] = useState('')
  const [suggestedType, setSuggestedType] = useState('')
  const mutation = useMutation('/patient-consultations', 'POST', (data) => {
    navigate(`/portal/records/${encodeURIComponent(data.record_id)}`)
  }, {
    recovery,
    kind: 'create',
    validateResponse: (data) => typeof data?.record_id === 'string' && /^[1-9]\d*$/.test(data.record_id),
  })
  const snapshot = recovery.context || {}

  function submit(event) {
    event.preventDefault()
    if (mutation.pending || mutation.requiresReadback) return
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    let payload
    try {
      payload = buildConsultationPayload(raw, { requireType: true })
    } catch (failure) {
      setLocalError(failure.message)
      return
    }
    setLocalError('')
    mutation.save(payload, raw)
  }

  const readback = {
    path: `/patients/${encodeURIComponent(patientId)}/medical-records`,
    paginated: true,
    mode: 'create',
    requireSelection: true,
    idField: 'ma_ho_so',
    columns: [['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại'], ['trang_thai', 'Trạng thái']],
    onConfirmed: (_data, selectedId) => {
      if (selectedId) navigate(`/portal/records/${encodeURIComponent(selectedId)}`)
    },
  }

  return <section>
    <Link className="page-back-link" to="/portal/records">← Hồ sơ của tôi</Link>
    <h1>Gửi khai báo ban đầu cho bác sĩ</h1>
    <ClassificationAssistant onSuggested={(res) => { if (res?.suggested_type) setSuggestedType(res.suggested_type) }} />
    <form key={recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Thông tin tự khai báo</legend>
        <SelfReportFields id={id} includeType snapshot={snapshot} selectedType={suggestedType} onTypeChange={setSuggestedType} />
        <button type="submit">{mutation.pending ? 'Đang gửi khai báo…' : 'Tạo hồ sơ và tiếp tục gửi ảnh'}</button>
      </fieldset>
      {localError && <p role="alert" className="error">{localError}</p>}
      <MutationStatus mutation={mutation} readback={readback} />
    </form>
  </section>
}

export function PatientSelfReportSection({ record, recordPath, reloadRecord }) {
  const id = useId()
  const historyState = useResource(`${recordPath}/clinical/personal-history?page=1&limit=1`)
  const recovery = useMutationRecovery(recordPath).forKey('patient-self-report-patch')
  const [localError, setLocalError] = useState('')
  const currentHistory = historyState.data?.items?.[0] || {}
  const canEdit = record.trang_thai === 'draft' && record.has_visit === false

  async function handleReload({ signal } = {}) {
    const [updatedRecord] = await Promise.all([
      typeof reloadRecord === 'function' ? reloadRecord({ signal }) : Promise.resolve(record),
      historyState.refetch({ signal }),
    ])
    return updatedRecord
  }

  const mutation = useMutation(`/patient-consultations/${encodeURIComponent(record.ma_ho_so)}`, 'PATCH', handleReload, {
    recovery,
    kind: 'update',
    validateResponse: (data) => String(data?.record_id) === String(record.ma_ho_so),
  })

  function submit(event) {
    event.preventDefault()
    if (mutation.pending || mutation.requiresReadback) return
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    let payload
    try {
      payload = buildConsultationPatchPayload(raw, record, currentHistory)
    } catch (failure) {
      setLocalError(failure.message)
      return
    }
    setLocalError('')
    mutation.save(payload)
  }

  const summaryFields = [
    ['thoi_gian_khoi_phat_tuan', 'Thời gian khởi phát (tuần)'],
    ['tien_su_gia_dinh', 'Tiền sử gia đình'],
    ['tien_su_gia_dinh_ghi_ro', 'Chi tiết tiền sử gia đình'],
    ['da_dieu_tri_truoc_kham', 'Đã điều trị trước khám'],
  ]
  const historyFields = PERSONAL_HISTORY_GROUPS.flatMap(([suffix, label]) => [
    [`tien_su_${suffix}`, label],
    [`tien_su_${suffix}_ghi_ro`, `Chi tiết ${label.toLowerCase()}`],
  ])

  return <section aria-label="Thông tin tự khai báo của bạn">
    <h2>Thông tin tự khai báo và tiền sử bản thân</h2>
    <FieldDetails record={record} fields={summaryFields} />
    <ResourceState {...historyState} />
    {!historyState.loading && !historyState.error && (
      <FieldDetails record={currentHistory} fields={historyFields} />
    )}
    {canEdit && !historyState.loading && !historyState.error ? (
      <details>
        <summary>Sửa khai báo</summary>
        <form className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
          <fieldset disabled={mutation.pending || mutation.requiresReadback}>
            <legend>Cập nhật khai báo ban đầu (trước khi bác sĩ tiếp nhận)</legend>
            <SelfReportFields key={JSON.stringify({ r: record, h: currentHistory })} id={id} initialRecord={record} initialHistory={currentHistory} />
            <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu thay đổi khai báo'}</button>
          </fieldset>
          {localError && <p role="alert" className="error">{localError}</p>}
        </form>
      </details>
    ) : (
      record.has_visit && <p role="status">Bác sĩ đã tiếp nhận hồ sơ; phần khai báo ban đầu đã chuyển sang chỉ đọc.</p>
    )}
    <MutationStatus
      mutation={mutation}
      reload={handleReload}
      readback={{ mode: 'update', expectedIdField: 'ma_ho_so', expectedId: record.ma_ho_so, fields: summaryFields }}
    />
  </section>
}
