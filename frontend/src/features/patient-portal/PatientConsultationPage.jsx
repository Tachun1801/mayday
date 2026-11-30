import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useResource } from '../../shared/use-resource.js'
import { FieldDetails, ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useSession } from '../auth/context.js'
import {
  PERSONAL_HISTORY_GROUPS,
  buildConsultationPatchPayload,
  buildConsultationPayload,
} from './portal.js'

function SelfReportFields({ id, includeType = false, initialRecord = {}, initialHistory = {}, snapshot = {} }) {
  const val = (key, fallback = '') => {
    if (snapshot && snapshot[key] !== undefined) return String(snapshot[key] ?? '')
    return fallback == null ? '' : String(fallback)
  }
  return <>
    {includeType && (
      <label htmlFor={`${id}-type`}>Mẫu khai báo ban đầu (bác sĩ sẽ kết luận chính thức khi khám)
        <select id={`${id}-type`} name="loai_benh_an" required defaultValue={val('loai_benh_an', '')}>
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
      <select id={`${id}-family`} name="tien_su_gia_dinh" defaultValue={val('tien_su_gia_dinh', initialRecord?.tien_su_gia_dinh)}>
        <option value="">Chưa ghi nhận</option>
        <option value="Co">Có</option>
        <option value="Khong">Không</option>
        <option value="Khong ro">Không rõ</option>
      </select>
    </label>
    <label htmlFor={`${id}-family-detail`}>Chi tiết tiền sử gia đình (bắt buộc khi chọn Có; để trống khi chọn Không/Không rõ)
      <textarea
        id={`${id}-family-detail`}
        name="tien_su_gia_dinh_ghi_ro"
        rows={2}
        maxLength={8000}
        defaultValue={val('tien_su_gia_dinh_ghi_ro', initialRecord?.tien_su_gia_dinh_ghi_ro)}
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
      <legend>Tiền sử bản thân (chọn Có cần ghi rõ chi tiết; chọn Không hoặc Chưa ghi nhận hãy để trống chi tiết)</legend>
      {PERSONAL_HISTORY_GROUPS.map(([suffix, label]) => {
        const flagKey = `tien_su_${suffix}`
        const detailKey = `tien_su_${suffix}_ghi_ro`
        const initialFlag = initialHistory?.[flagKey]
        const defaultFlag = val(
          flagKey,
          initialFlag === true ? 'true' : initialFlag === false ? 'false' : '',
        )
        const defaultDetail = val(detailKey, initialHistory?.[detailKey])
        return <div key={suffix} className="history-pair">
          <label htmlFor={`${id}-${flagKey}`}>{label}
            <select id={`${id}-${flagKey}`} name={flagKey} defaultValue={defaultFlag}>
              <option value="">Chưa ghi nhận</option>
              <option value="true">Có</option>
              <option value="false">Không</option>
            </select>
          </label>
          <label htmlFor={`${id}-${detailKey}`}>Chi tiết {label.toLowerCase()}
            <input
              id={`${id}-${detailKey}`}
              name={detailKey}
              maxLength={2000}
              defaultValue={defaultDetail}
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
    <Link to="/portal/records">← Hồ sơ của tôi</Link>
    <h1>Gửi khai báo ban đầu cho bác sĩ</h1>
    <p>Tạo hồ sơ chờ bác sĩ tiếp nhận. Sau khi lưu khai báo, bạn sẽ được chuyển ngay tới trang chi tiết hồ sơ để tải ảnh vết thương (tổn thương da) lên hệ thống.</p>
    <p role="note">Lưu ý phạm vi lưu trữ hiện hành: hệ thống lưu các trường thời gian khởi phát, tiền sử gia đình, tình trạng đã điều trị, 7 nhóm tiền sử bản thân và ảnh đính kèm. Mô tả triệu chứng chi tiết trong phiên khám do bác sĩ ghi nhận sau khi tiếp nhận hồ sơ; với hồ sơ mề đay mạn (MAN), bạn có thể bổ sung thêm đợt/vị trí tổn thương và thuốc dùng gần thời điểm xuất hiện ở bước tiếp theo.</p>
    <form key={recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Thông tin tự khai báo</legend>
        <SelfReportFields id={id} includeType snapshot={snapshot} />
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
        <form key={JSON.stringify({ r: record, h: currentHistory })} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
          <fieldset disabled={mutation.pending || mutation.requiresReadback}>
            <legend>Cập nhật khai báo ban đầu (trước khi bác sĩ tiếp nhận)</legend>
            <SelfReportFields id={id} initialRecord={record} initialHistory={currentHistory} />
            <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu thay đổi khai báo'}</button>
          </fieldset>
          {localError && <p role="alert" className="error">{localError}</p>}
          <MutationStatus
            mutation={mutation}
            reload={handleReload}
            readback={{ mode: 'update', expectedIdField: 'ma_ho_so', expectedId: record.ma_ho_so }}
          />
        </form>
      </details>
    ) : (
      <>
        {record.has_visit && <p role="status">Bác sĩ đã tiếp nhận hồ sơ; phần khai báo ban đầu đã chuyển sang chỉ đọc.</p>}
        {mutation.requiresReadback && (
          <MutationStatus
            mutation={mutation}
            reload={handleReload}
            readback={{ mode: 'update', expectedIdField: 'ma_ho_so', expectedId: record.ma_ho_so }}
          />
        )}
      </>
    )}
  </section>
}
