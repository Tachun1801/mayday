import { useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { useSession } from '../auth/context.js'
import { RED_FLAG_QUESTIONS, applyEmergencyCallButtonClick, redFlagScreeningPayload, matchScreeningReadback } from './portal.js'

const emptyAnswers = () => Object.fromEntries(RED_FLAG_QUESTIONS.map(([key]) => [key, null]))
const EMERGENCY_PHONE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_EMERGENCY_PHONE) || '115'

export function PatientScreeningPage() {
  const id = useId()
  const { session } = useSession()
  const patientId = session?.user?.patient_id
  const recovery = useMutationRecovery(`red-flag:${patientId || 'guest'}`)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [latestResult, setLatestResult] = useState(null)
  const [error, setError] = useState('')
  const [answers, setAnswers] = useState(emptyAnswers)
  const operationId = useRef(null)
  const matchedResult = useRef(null)
  const [confirmCall, setConfirmCall] = useState('')
  const [pressedCall, setPressedCall] = useState(false)
  const [phoneInput, setPhoneInput] = useState('')
  const [pressedAt, setPressedAt] = useState('')
  const reloadHistory = () => setHistoryRevision((value) => value + 1)
  function finishScreening(saved) {
    setLatestResult(saved)
    setAnswers(emptyAnswers())
    setConfirmCall('')
    setPressedCall(false)
    setPhoneInput('')
    setPressedAt('')
    operationId.current = null
    reloadHistory()
  }
  const mutation = useMutation(
    '/red-flag-screenings',
    'POST',
    finishScreening,
    { recovery: recovery.forKey('submit'), kind: 'create', validateResponse: (saved) =>
      Boolean(saved?.id && saved.ma_phien_ung_dung === operationId.current &&
        ['CHUYEN_BUOC_1', 'NGUY_CO_PHAN_VE'].includes(saved.ket_qua_dieu_huong)) },
  )
  if (!patientId) {
    return (
      <section>
        <h1>Sàng lọc báo động đỏ</h1>
        <p role="alert">Chức năng tự sàng lọc báo động đỏ chỉ dành cho tài khoản bệnh nhân.</p>
      </section>
    )
  }

  const hasDanger = Object.values(answers).some(Boolean)

  function toggleAnswer(key, checked) {
    setLatestResult(null)
    setAnswers((prev) => {
      const next = { ...prev, [key]: checked }
      if (!Object.values(next).some(Boolean)) {
        setConfirmCall('')
        setPressedCall(false)
        setPhoneInput('')
        setPressedAt('')
      }
      return next
    })
  }

  function submit(event) {
    event.preventDefault()
    try {
      const draft = {
        answers,
        xacNhanGoi: confirmCall,
        daNhanNutGoi: pressedCall,
        soDienThoaiCapCuu: phoneInput,
        thoiDiemNhanNutGoi: pressedAt,
      }
      // Validate before allocating an operation; rerenders/recovery never mint another UUID.
      redFlagScreeningPayload(draft)
      operationId.current ||= crypto.randomUUID()
      const payload = redFlagScreeningPayload({ ...draft, applicationSessionId: operationId.current })
      setError('')
      mutation.save(payload, { patient_id: String(patientId), payload })
    } catch (failure) {
      setError(failure.message)
    }
  }

  const readback = {
    path: '/red-flag-screenings/me',
    paginated: true,
    mode: 'create',
    idField: 'ma_luot_sang_loc',
    findTarget: (data) => {
      const row = matchScreeningReadback(data.items, mutation.recovery.context, String(patientId))
      matchedResult.current = row
      return row
    },
    apply: (row) => setLatestResult(row),
    onConfirmed: () => finishScreening(matchedResult.current),
    onConflictResolved: () => finishScreening(matchedResult.current),
    columns: [
      ['ma_luot_sang_loc', 'Mã lượt'],
      ['co_nguy_co_phan_ve', 'Nguy cơ phản vệ'],
      ['ket_qua_dieu_huong', 'Điều hướng hệ thống'],
      ['thoi_diem_hoan_tat', 'Thời điểm hoàn tất'],
    ],
  }

  return <section>
    <h1>Sàng lọc báo động đỏ</h1>
    <p>Kiểm tra nhanh các dấu hiệu cấp tính cần xử trí y tế khẩn cấp.</p>
    {latestResult && (
      <div role="status" className={`clinical-detail ${latestResult.co_nguy_co_phan_ve ? 'danger-callout' : ''}`}>
        <h2>Kết quả lượt sàng lọc #{latestResult.id || latestResult.ma_luot_sang_loc}</h2>
        <p>
          Nguy cơ phản vệ: <strong>{latestResult.co_nguy_co_phan_ve ? 'Có (Cảnh báo phản vệ)' : 'Không'}</strong> · Điều hướng đã lưu: <strong>{formatEnumDisplay(null, latestResult.ket_qua_dieu_huong)}</strong>
        </p>
        {latestResult.co_nguy_co_phan_ve && (
          <div className="confirm-actions-row" style={{ marginTop: '0.5rem' }}>
            <a className="button-link danger" href={`tel:${EMERGENCY_PHONE}`}>
              Gọi cấp cứu {EMERGENCY_PHONE} ngay
            </a>
            <span>Hoặc đến khoa Cấp cứu gần nhất ngay lập tức.</span>
          </div>
        )}
        {latestResult.ket_qua_dieu_huong === 'CHUYEN_BUOC_1' && <Link to="/portal/consultations/new">Tiếp tục gửi khai báo và ảnh vết thương</Link>}
      </div>
    )}
    <form key={mutation.recovery.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Câu hỏi sàng lọc triệu chứng cấp</legend>
        {RED_FLAG_QUESTIONS.map(([key, label]) => (
          <label key={key} htmlFor={`${id}-${key}`}>
            {label}
            <select
              id={`${id}-${key}`}
              name={key}
              required
              value={answers[key] === null ? '' : String(answers[key])}
              onChange={(event) => toggleAnswer(key, event.target.value === 'true')}
            >
              <option value="" disabled>Chọn Có hoặc Không</option>
              <option value="true">Có</option>
              <option value="false">Không</option>
            </select>
          </label>
        ))}

        {hasDanger && <fieldset className="danger-fieldset">
          <legend>Xác nhận liên hệ cấp cứu (khi có dấu hiệu cảnh báo)</legend>
          <div role="alert" className="emr-alert emr-alert--danger" style={{ marginBottom: '0.65rem' }}>
            <p style={{ margin: '0 0 0.45rem' }}>
              <strong>⚠ CẢNH BÁO PHẢN VỆ KHẨN CẤP:</strong> Bạn có dấu hiệu nguy hiểm cần được xử trí y tế ngay lập tức.
            </p>
            <a
              className="button-link danger"
              href={`tel:${EMERGENCY_PHONE}`}
              onClick={() => {
                const next = applyEmergencyCallButtonClick({ emergencyPhone: EMERGENCY_PHONE })
                setConfirmCall(next.confirmCall)
                setPressedCall(next.pressedCall)
                setPhoneInput(next.phoneInput)
                setPressedAt(next.pressedAt)
              }}
            >
              Gọi cấp cứu {EMERGENCY_PHONE} ngay
            </a>
          </div>
          <label htmlFor={`${id}-confirm-call`}>Bạn có xác nhận muốn gọi hỗ trợ cấp cứu không?
            <select
              id={`${id}-confirm-call`}
              name="xac_nhan_muon_goi_cap_cuu"
              required
              value={confirmCall}
              onChange={(event) => {
                const next = event.target.value
                setConfirmCall(next)
                if (next !== 'true') {
                  setPressedCall(false)
                  setPhoneInput('')
                  setPressedAt('')
                }
              }}
            >
              <option value="" disabled>Chọn Có hoặc Không</option>
              <option value="true">Có, xác nhận muốn liên hệ cấp cứu</option>
              <option value="false">Không</option>
            </select>
          </label>
          <label htmlFor={`${id}-pressed-call`} style={confirmCall !== 'true' ? { opacity: 0.65 } : undefined}>
            <input
              id={`${id}-pressed-call`}
              name="da_nhan_nut_goi_cap_cuu"
              type="checkbox"
              disabled={confirmCall !== 'true'}
              checked={pressedCall}
              onChange={(event) => {
                const checked = event.target.checked
                setPressedCall(checked)
                if (checked) {
                  setPressedAt(new Date().toISOString())
                  if (!phoneInput.trim()) setPhoneInput(EMERGENCY_PHONE)
                } else {
                  setPhoneInput('')
                  setPressedAt('')
                }
              }}
            />
            Ghi nhận đã thực hiện thao tác gọi cấp cứu
          </label>
          {confirmCall !== 'true' ? (
            <p className="field-hint">
              Chọn &ldquo;Có, xác nhận muốn liên hệ cấp cứu&rdquo; hoặc bấm nút Gọi cấp cứu {EMERGENCY_PHONE} ở trên để ghi nhận cuộc gọi.
            </p>
          ) : !pressedCall ? (
            <p className="field-hint">
              Tùy chọn: Tick ô trên nếu bạn đã liên hệ cấp cứu để lưu số điện thoại và thời điểm gọi, hoặc bấm Gửi kết quả sàng lọc ngay.
            </p>
          ) : null}
          {pressedCall && <>
            <label htmlFor={`${id}-emergency-phone`}>Số điện thoại cấp cứu đã liên hệ (bạn tự nhập)
              <input
                id={`${id}-emergency-phone`}
                name="so_dien_thoai_cap_cuu"
                type="text"
                maxLength={20}
                required
                value={phoneInput}
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder={`VD: ${EMERGENCY_PHONE} hoặc số cơ sở cấp cứu đã gọi`}
              />
            </label>
            <button type="button" className="secondary" onClick={() => setPhoneInput(EMERGENCY_PHONE)}>
              Điền nhanh {EMERGENCY_PHONE}
            </button>
            <p>Thời điểm ghi nhận thao tác: {pressedAt}</p>
          </>}
        </fieldset>}
        <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Gửi kết quả sàng lọc'}</button>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <MutationStatus mutation={mutation} reload={reloadHistory} readback={readback} />
    </form>

    <RemoteTable
      title="Lịch sử sàng lọc báo động đỏ của tôi"
      path="/red-flag-screenings/me"
      refreshKey={historyRevision}
      idField="ma_luot_sang_loc"
      columns={[
        ['ma_luot_sang_loc', 'Mã lượt'],
        ['thoi_diem_hoan_tat', 'Thời điểm hoàn tất'],
        ['co_nguy_co_phan_ve', 'Nguy cơ phản vệ'],
        ['ket_qua_dieu_huong', 'Kết quả điều hướng'],
      ]}
    />
  </section>
}
