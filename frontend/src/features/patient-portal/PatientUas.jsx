import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { UasCyclesTable, UasWeeklySeverityCard } from '../medical-records/UasSummary.jsx'
import { AasTrendChart, UasTrendChart } from '../medical-records/ScoreTrendChart.jsx'
import { DailyAasForm } from './PatientAasForm.jsx'
import { useExistingEntry } from '../../shared/use-existing-entry.js'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useResource } from '../../shared/use-resource.js'
import {
  activeRecord,
  addCalendarDays,
  buildCycleRecoveryContext,
  createCyclePayload,
  dailyPayload,
  eligibleCyclesForDay,
  isEligibleUasRecord,
  isValidCycleDto,
  matchCycleConflictReadback,
  matchCycleReadback,
  msUntilNextVietnamDay,
  ownRecord,
  parseRequestedRecordId,
  todayInVietnam,
} from './portal.js'

function useVietnamDay(enabled = true) {
  const [day, setDay] = useState(() => todayInVietnam())

  useEffect(() => {
    if (!enabled) return undefined
    let timerId = null
    const syncDay = () => {
      const nextDay = todayInVietnam()
      setDay((current) => (current === nextDay ? current : nextDay))
    }
    const schedule = () => {
      if (timerId !== null) clearTimeout(timerId)
      const waitMs = Math.min(msUntilNextVietnamDay(new Date()) + 50, 60_000)
      timerId = setTimeout(() => {
        syncDay()
        schedule()
      }, waitMs)
    }
    const handleWake = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      syncDay()
      schedule()
    }
    schedule()
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleWake)
      window.addEventListener('pageshow', handleWake)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleWake)
    }
    return () => {
      if (timerId !== null) clearTimeout(timerId)
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleWake)
        window.removeEventListener('pageshow', handleWake)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleWake)
      }
    }
  }, [enabled])

  return day
}

export function PatientUasPage() {
  const { session } = useSession(), patientId = session.user.patient_id
  const [searchParams] = useSearchParams()
  const rawRequestedRecord = searchParams.get('record')
  const requestedRecordId = parseRequestedRecordId(rawRequestedRecord)
  const canWrite = hasAllowedAction(session.user, 'uas.write')
  const [selectedRecord, setSelectedRecord] = useState(null)
  const [dismissedRequested, setDismissedRequested] = useState(false)
  const [saved, setSaved] = useState(null)
  const [createdCycle, setCreatedCycle] = useState(null)
  const [cyclePage, setCyclePage] = useState(1)
  const [historyRevision, setHistoryRevision] = useState(0)
  const recovery = useMutationRecovery(`uas:${patientId}`)
  const reloadHistory = () => setHistoryRevision((value) => value + 1)
  const activeToday = useVietnamDay()
  const prevDayRef = useRef(activeToday)
  const requestedRecordState = useResource(
    requestedRecordId ? `/medical-records/${encodeURIComponent(requestedRecordId)}` : '',
    { enabled: Boolean(session?.id && requestedRecordId && !selectedRecord && !dismissedRequested) },
  )
  const verifiedRequestedRecord = !selectedRecord && !dismissedRequested && requestedRecordState.data && isEligibleUasRecord(requestedRecordState.data, patientId)
    ? requestedRecordState.data
    : null
  const requestedRecordNotice = !selectedRecord && !dismissedRequested && rawRequestedRecord
    ? (!requestedRecordId
        ? 'Mã hồ sơ trên đường dẫn không hợp lệ. Vui lòng chọn hồ sơ mề đay mạn đang theo dõi bên dưới.'
        : requestedRecordState.error
          ? `Không thể mở hồ sơ #${requestedRecordId}: ${requestedRecordState.error}`
          : (!requestedRecordState.loading && requestedRecordState.data && !verifiedRequestedRecord
              ? `Hồ sơ #${requestedRecordId} không thuộc loại mề đay mạn đang theo dõi của bạn.`
              : ''))
    : ''
  const record = selectedRecord || verifiedRequestedRecord
  const setRecord = (next) => {
    if (next === null) setDismissedRequested(true)
    setSelectedRecord(next)
  }
  const cyclesState = useResource(`/patients/${encodeURIComponent(patientId)}/uas-cycles?page=${cyclePage}&limit=20`, { refreshKey: historyRevision })
  const eligibilityState = useResource('/uas7-scores/eligibility', { enabled: Boolean(patientId), refreshKey: historyRevision })
  const existingTodayUas = useExistingEntry(`/patients/${encodeURIComponent(patientId)}/uas`, 'ngay_cham_diem', activeToday, {
    enabled: Boolean(patientId && canWrite),
    refreshKey: historyRevision,
  })
  const availableCycles = eligibleCyclesForDay(cyclesState.data?.items || [], activeToday)

  useEffect(() => {
    if (prevDayRef.current === activeToday) return
    prevDayRef.current = activeToday
    setSaved((current) => (current?.ngay_cham_diem === activeToday ? current : null))
    setCreatedCycle((current) => (current && current.ngay_bat_dau <= activeToday && activeToday <= current.ngay_ket_thuc ? current : null))
    setHistoryRevision((value) => value + 1)
  }, [activeToday])

  const activeSaved = saved && saved.ngay_cham_diem === activeToday ? saved : null
  const existingTodayEntry = !activeSaved && existingTodayUas.entry && existingTodayUas.entry.ngay_cham_diem === activeToday ? existingTodayUas.entry : null
  const activeCreatedCycle = createdCycle && createdCycle.ngay_bat_dau <= activeToday && activeToday <= createdCycle.ngay_ket_thuc ? createdCycle : null
  const preferredCycleId = activeCreatedCycle?.cycle_id || ''
  const eligibility = eligibilityState.data && typeof eligibilityState.data === 'object' ? eligibilityState.data : null
  const eligibleRecordId = eligibility?.medical_record_id ?? eligibility?.active_medical_record_id ?? null
  return <section><h1>Nhật ký UAS</h1><p>Chấm điểm triệu chứng trong ngày (mỗi ngày ghi nhận 1 lần).</p>
    <SectionJumpBar
      allowToggleAll={false}
      badges={<span className="badge badge-neutral tabular-nums">Ngày {activeToday}</span>}
      sections={[
        { id: 'puas-today', label: 'Chấm điểm UAS hôm nay' },
        record && { id: 'puas-aas', label: 'Nhật ký phù mạch (AAS)' },
        { id: 'puas-history', label: 'Lịch sử & Biểu đồ UAS' },
        { id: 'puas-cycles', label: 'Chu kỳ & Mức độ tuần' },
      ]}
    />
    <div id="puas-today" className="jump-section">
      {requestedRecordNotice && <p role="alert" className="error">{requestedRecordNotice}</p>}
      {!canWrite && <p role="status">Tài khoản chỉ được xem nhật ký; không có quyền ghi UAS/AAS hoặc tạo chu kỳ.</p>}
      {existingTodayEntry && (
        <p role="status">Lịch sử đã ghi nhận điểm UAS hôm nay ({existingTodayEntry.ngay_cham_diem} · UAS ngày: {existingTodayEntry.diem_uas_ngay}). Mỗi ngày chỉ ghi một lần.</p>
      )}
      {eligibility && (
        <p role="status">
          Điều kiện chấm điểm UAS7: <strong>{eligibility.eligible === 'true' || eligibility.eligible === true ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}</strong>
          {eligibleRecordId ? ` · Hồ sơ mạn đang mở: #${eligibleRecordId}` : ''}
          {eligibility.reason ? ` (${eligibility.reason})` : ''}
          {!record && canWrite && eligibleRecordId && (
            <> <button type="button" className="secondary" onClick={() => setRecord({ ma_ho_so: String(eligibleRecordId), ma_benh_nhan: String(patientId), loai_benh_an: 'MAN', trang_thai: 'in_progress' })}>Dùng hồ sơ #{eligibleRecordId}</button></>
          )}
        </p>
      )}
    {record && canWrite && <UasCycleCreateForm
      key={`cycle:${record.ma_ho_so}`}
      record={record}
      patientId={patientId}
      activeDay={activeToday}
      hasEligibleCycle={availableCycles.length > 0 || Boolean(activeCreatedCycle)}
      createdCycle={activeCreatedCycle}
      onCreated={(result) => { setCreatedCycle(result); reloadHistory() }}
      reload={reloadHistory}
      recovery={recovery.forKey(`uas-cycle:${record.ma_ho_so}`)}
    />}
    {activeSaved ? <div role="status"><h2>Đã lưu điểm ngày {activeSaved.ngay_cham_diem}</h2><p>HSS: {activeSaved.diem_san_phu_hss} · ISS: {activeSaved.diem_ngua_iss} · UAS ngày đã lưu: {activeSaved.diem_uas_ngay}{activeSaved.ma_chu_ky ? ` · Chu kỳ #${activeSaved.ma_chu_ky}${activeSaved.ngay_thu_may_trong_chu_ky ? ` (ngày ${activeSaved.ngay_thu_may_trong_chu_ky}/7)` : ''}` : ''}{activeSaved.trang_thai_dung_thuoc ? ` · Thuốc: ${activeSaved.trang_thai_dung_thuoc}` : ''}</p></div> : record
      ? canWrite && <DailyUasForm
          key={`${record.ma_ho_so}:${activeToday}`}
          record={record}
          patientId={patientId}
          activeDay={activeToday}
          existingState={existingTodayUas}
          cycles={availableCycles}
          cyclesState={cyclesState}
          cyclePage={cyclePage}
          onCyclePageChange={setCyclePage}
          createdCycle={activeCreatedCycle}
          defaultCycleId={preferredCycleId}
          onSaved={(result) => { setSaved(result); reloadHistory() }}
          reload={reloadHistory}
          changeRecord={() => { setRecord(null); setCreatedCycle(null); setCyclePage(1) }}
          recovery={recovery.forKey(`uas:${record.ma_ho_so}`)}
        />
      : <><p>Chọn hồ sơ mề đay mạn đang theo dõi để ghi điểm hoặc tạo chu kỳ 7 ngày. Nếu chưa có hồ sơ phù hợp, liên hệ cơ sở y tế.</p>
        <RemoteTable title="Chọn hồ sơ để ghi UAS" path={`/patients/${encodeURIComponent(patientId)}/medical-records`} idField="ma_ho_so" columns={[
          ['ma_ho_so', 'Hồ sơ'], ['loai_benh_an', 'Loại bệnh án'], ['trang_thai', 'Trạng thái'],
        ]} renderDetails={(item) => ownRecord(item, patientId) && item.loai_benh_an === 'MAN' && activeRecord(item)
          ? <button type="button" onClick={() => setRecord(item)}>Chọn hồ sơ này để ghi UAS</button>
          : <p>Chỉ ghi điểm trên hồ sơ mề đay mạn còn đang theo dõi của bạn.</p>} /></>}
    </div>
    {record && <div id="puas-aas" className="jump-section">
      {canWrite && <DailyAasForm
        key={`aas:${record.ma_ho_so}:${activeToday}`}
        record={record}
        activeDay={activeToday}
        reload={reloadHistory}
        recovery={recovery.forKey(`aas:${record.ma_ho_so}`)}
      />}
      <RemoteTable
        title={`Lịch sử AAS đã lưu · hồ sơ ${record.ma_ho_so}`}
        path={`/medical-records/${encodeURIComponent(record.ma_ho_so)}/aas`}
        refreshKey={historyRevision}
        idField="ma_nhat_ky_aas"
        columns={[
          ['ngay_theo_doi', 'Ngày theo dõi'],
          ['co_dot_sung_phu', 'Có sưng phù'],
          ['diem_aas_ngay', 'Điểm AAS ngày'],
        ]}
      />
      <AasTrendChart path={`/medical-records/${encodeURIComponent(record.ma_ho_so)}/aas`} refreshKey={historyRevision} />
    </div>}
    <div id="puas-history" className="jump-section">
      <UasTrendChart path={`/patients/${encodeURIComponent(patientId)}/uas`} refreshKey={historyRevision} />
      <RemoteTable title="Lịch sử điểm đã lưu" path={`/patients/${encodeURIComponent(patientId)}/uas`} refreshKey={historyRevision} idField="ma_nhat_ky_uas" columns={[
        ['ngay_cham_diem', 'Ngày'], ['diem_san_phu_hss', 'HSS · Sẩn phù'], ['diem_ngua_iss', 'ISS · Ngứa'], ['diem_uas_ngay', 'UAS ngày'], ['trang_thai_ngay', 'Trạng thái ngày'], ['trang_thai_dung_thuoc', 'Dùng thuốc'],
      ]} />
    </div>
    <div id="puas-cycles" className="jump-section">
      <UasWeeklySeverityCard patientId={patientId} refreshKey={historyRevision} />
      <UasCyclesTable path={`/patients/${encodeURIComponent(patientId)}/uas-cycles`} refreshKey={historyRevision} />
    </div>
  </section>
}
export function UasCycleCreateForm({ record, patientId, activeDay = null, hasEligibleCycle = false, createdCycle = null, onCreated, reload, recovery }) {
  const { session } = useSession()
  const resolvedPatientId = patientId || session?.user?.patient_id
  const observedDay = useVietnamDay(!activeDay)
  const [overrideDay, setOverrideDay] = useState(null)
  const day = overrideDay && overrideDay > (activeDay || observedDay) ? overrideDay : (activeDay || observedDay)
  const lastVerifiedCycleRef = useRef(null)
  const mutation = useMutation(
    `/medical-records/${encodeURIComponent(record.ma_ho_so)}/uas-cycles`,
    'POST',
    onCreated,
    {
      recovery,
      kind: 'create',
      validateResponse: (res) => isValidCycleDto(res, res?.ngay_bat_dau, res?.ngay_ket_thuc),
    },
  )
  const [errorState, setErrorState] = useState({ text: '', day })
  const error = errorState.day === day ? errorState.text : ''

  function submit(event) {
    event.preventDefault()
    try {
      const nowDay = todayInVietnam()
      if (day !== nowDay) {
        setOverrideDay(nowDay)
        throw new Error('Ngày đã bước sang ngày mới theo giờ Việt Nam. Vui lòng kiểm tra lại ngày bắt đầu chu kỳ trước khi gửi.')
      }
      const data = createCyclePayload(day)
      const snapshot = buildCycleRecoveryContext(record.ma_ho_so, resolvedPatientId, day)
      lastVerifiedCycleRef.current = null
      setErrorState({ text: '', day })
      mutation.save(data, snapshot)
    } catch (failure) {
      setErrorState({ text: failure.message, day: todayInVietnam() })
    }
  }

  const activeSnapshot = mutation.recovery?.context || (
    resolvedPatientId && record?.ma_ho_so && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? { record_id: String(record.ma_ho_so), patient_id: String(resolvedPatientId), ngay_bat_dau: day, ngay_ket_thuc: addCalendarDays(day, 6) }
      : null
  )

  const readback = resolvedPatientId ? {
    path: `/patients/${encodeURIComponent(resolvedPatientId)}/uas-cycles`,
    paginated: true,
    mode: 'create',
    idField: 'ma_chu_ky',
    columns: [['ma_chu_ky', 'Mã chu kỳ'], ['ngay_bat_dau', 'Ngày bắt đầu'], ['ngay_ket_thuc', 'Ngày kết thúc'], ['trang_thai_chu_ky', 'Trạng thái']],
    findTarget: (data) => {
      const snapshot = mutation.recovery?.context || activeSnapshot
      const matched = mutation.recovery?.conflict
        ? matchCycleConflictReadback(data?.items, snapshot)
        : matchCycleReadback(data?.items, snapshot)
      lastVerifiedCycleRef.current = matched
      return matched
    },
    apply: () => {
      reload?.()
    },
    onConfirmed: () => {
      const matched = lastVerifiedCycleRef.current
      lastVerifiedCycleRef.current = null
      if (matched) {
        onCreated?.({
          cycle_id: String(matched.ma_chu_ky ?? matched.cycle_id),
          ngay_bat_dau: matched.ngay_bat_dau,
          ngay_ket_thuc: matched.ngay_ket_thuc,
          trang_thai_chu_ky: matched.trang_thai_chu_ky,
        })
      }
    },
  } : null

  return <form key={`${mutation.recovery.generation}:${record.ma_ho_so}`} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}>
      <legend>Chu kỳ theo dõi UAS7 (7 ngày) · bắt đầu từ {day}</legend>
      <p>Hệ thống tự tính ngày kết thúc (+6 ngày) và chặn tạo chu kỳ chồng lấn khoảng ngày đã có.</p>
      {createdCycle && <p role="status">Đã tạo chu kỳ #{createdCycle.cycle_id} ({createdCycle.ngay_bat_dau} → {createdCycle.ngay_ket_thuc}). Bạn có thể chọn chu kỳ này khi ghi điểm hôm nay.</p>}
      {!createdCycle && hasEligibleCycle && <p>Bạn đã có chu kỳ đang theo dõi phủ ngày hôm nay; bạn có thể chọn trực tiếp trong biểu mẫu ghi điểm bên dưới.</p>}
      <button type="submit" disabled={hasEligibleCycle || Boolean(createdCycle)}>
        {hasEligibleCycle || Boolean(createdCycle) ? 'Đã có chu kỳ phủ ngày hôm nay' : 'Bắt đầu chu kỳ 7 ngày từ hôm nay'}
      </button>
    </fieldset>
    {error && <p role="alert" className="error">{error}</p>}
    <MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form>
}
export function DailyUasForm({
  record,
  patientId,
  activeDay = null,
  existingState = null,
  cycles = [],
  cyclesState = null,
  cyclePage = 1,
  onCyclePageChange = null,
  createdCycle = null,
  defaultCycleId = '',
  onSaved,
  reload,
  changeRecord,
  recovery,
}) {
  const { session } = useSession()
  const resolvedPatientId = patientId || session?.user?.patient_id
  const id = useId()
  const observedDay = useVietnamDay(!activeDay)
  const [overrideDay, setOverrideDay] = useState(null)
  const day = overrideDay && overrideDay > (activeDay || observedDay) ? overrideDay : (activeDay || observedDay)
  const mutation = useMutation('/uas/daily', 'POST', onSaved, { recovery, kind: 'create' })
  const [errorState, setErrorState] = useState({ text: '', day })
  const error = errorState.day === day ? errorState.text : ''

  const [draftScores, setDraftScores] = useState({ hss: '', iss: '', medicationStatus: '', day, generation: mutation.recovery.generation })
  const currentHss = draftScores.day === day && draftScores.generation === mutation.recovery.generation ? draftScores.hss : ''
  const currentIss = draftScores.day === day && draftScores.generation === mutation.recovery.generation ? draftScores.iss : ''
  const currentMedicationStatus = draftScores.day === day && draftScores.generation === mutation.recovery.generation ? draftScores.medicationStatus : ''
  const updateDraftScores = (patch) => setDraftScores((prev) => {
    const base = prev.day === day && prev.generation === mutation.recovery.generation
      ? prev
      : { hss: '', iss: '', medicationStatus: '', day, generation: mutation.recovery.generation }
    return { ...base, ...patch }
  })

  const [cycleChoice, setCycleChoice] = useState({ value: '', item: null, explicit: false, day })
  const [confirmUnlinkedState, setConfirmUnlinkedState] = useState({ checked: false, day })
  const confirmUnlinkedOnError = confirmUnlinkedState.day === day && confirmUnlinkedState.checked

  const cyclesLoading = Boolean(cyclesState?.loading)
  const cyclesError = cyclesState?.error || ''
  const rawCycleItems = cyclesState
    ? (Array.isArray(cyclesState.data?.items) ? cyclesState.data.items : [])
    : (Array.isArray(cycles) ? cycles : [])
  const totalCycles = cyclesState && cyclesState.data?.total !== undefined
    ? Number(cyclesState.data.total)
    : rawCycleItems.length
  const pageEligible = eligibleCyclesForDay(rawCycleItems, day)

  const normCreated = createdCycle && isValidCycleDto(createdCycle) && createdCycle.ngay_bat_dau <= day && day <= createdCycle.ngay_ket_thuc
    ? {
        ma_chu_ky: String(createdCycle.cycle_id ?? createdCycle.ma_chu_ky),
        ngay_bat_dau: createdCycle.ngay_bat_dau,
        ngay_ket_thuc: createdCycle.ngay_ket_thuc,
        trang_thai_chu_ky: createdCycle.trang_thai_chu_ky,
      }
    : null

  const selectableCycles = [...pageEligible]
  if (normCreated && !selectableCycles.some((item) => String(item.ma_chu_ky) === normCreated.ma_chu_ky)) {
    selectableCycles.unshift(normCreated)
  }
  if (cycleChoice.day === day && cycleChoice.item && !selectableCycles.some((item) => String(item.ma_chu_ky) === String(cycleChoice.item.ma_chu_ky))) {
    selectableCycles.unshift(cycleChoice.item)
  }

  const effectiveSelectedCycleId = (cycleChoice.day === day && cycleChoice.explicit)
    ? cycleChoice.value
    : (defaultCycleId && selectableCycles.some((item) => String(item.ma_chu_ky) === String(defaultCycleId)))
      ? String(defaultCycleId)
      : (cycleChoice.day === day ? cycleChoice.value : '')

  function submit(event) {
    event.preventDefault()
    try {
      const form = new FormData(event.currentTarget)
      const nowDay = todayInVietnam()
      if (day !== nowDay) {
        setOverrideDay(nowDay)
        throw new Error('Ngày đã bước sang ngày mới theo giờ Việt Nam. Biểu mẫu đã cập nhật ngày mới; vui lòng kiểm tra lại và gửi điểm.')
      }
      if (cyclesLoading) {
        throw new Error('Đang tải danh sách chu kỳ UAS7. Vui lòng chờ tải xong trước khi gửi điểm.')
      }
      const chosenCycleId = String(form.get('cycle_id') ?? effectiveSelectedCycleId ?? '').trim()
      if (cyclesError && !chosenCycleId && !confirmUnlinkedOnError) {
        throw new Error('Không tải được danh sách chu kỳ UAS7. Hãy bấm "Thử lại tải chu kỳ" hoặc tích xác nhận lưu điểm ngày độc lập không gắn chu kỳ.')
      }
      const hssVal = String(form.get('hss') ?? currentHss)
      const issVal = String(form.get('iss') ?? currentIss)
      const medVal = String(form.get('medication_status') ?? currentMedicationStatus).trim()
      const data = dailyPayload(record.ma_ho_so, day, hssVal, issVal, chosenCycleId, medVal)
      setErrorState({ text: '', day })
      mutation.save(data, {
        record_id: String(record.ma_ho_so),
        patient_id: String(resolvedPatientId || ''),
        ngay_cham_diem: day,
        diem_san_phu_hss: data.diem_san_phu_hss,
        diem_ngua_iss: data.diem_ngua_iss,
        ma_chu_ky: data.ma_chu_ky || null,
        trang_thai_dung_thuoc: data.trang_thai_dung_thuoc || null,
      })
    } catch (failure) {
      setErrorState({ text: failure.message, day: todayInVietnam() })
    }
  }
  const readback = resolvedPatientId ? {
    path: `/patients/${encodeURIComponent(resolvedPatientId)}/uas`,
    paginated: true,
    mode: 'terminal',
    idField: 'ma_nhat_ky_uas',
    columns: [['ngay_cham_diem', 'Ngày'], ['diem_san_phu_hss', 'HSS · Sẩn phù'], ['diem_ngua_iss', 'ISS · Ngứa'], ['diem_uas_ngay', 'UAS ngày'], ['trang_thai_dung_thuoc', 'Dùng thuốc']],
    apply: (data) => {
      reload?.()
      const targetDay = mutation.recovery?.context?.ngay_cham_diem || day
      const todayRow = data?.items?.find((row) => row.ngay_cham_diem === targetDay)
      if (todayRow) onSaved(todayRow)
    },
  } : null
  const alreadyRecordedToday = Boolean(
    existingState?.entry
    && existingState.entry.ngay_cham_diem === day
    && !mutation.requiresReadback,
  )
  return <div><form key={`${mutation.recovery.generation}:${day}`} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback || alreadyRecordedToday} hidden={alreadyRecordedToday}><legend>Điểm ngày {day} · hồ sơ {record.ma_ho_so}</legend>
      <input type="hidden" name="hss" value={currentHss} />
      <div className="uas-field-block">
        <span className="emr-field__label">Điểm sẩn phù (HSS · 0–3)</span>
        <div className="uas-severity-cards" role="group" aria-label="Chọn mức độ sẩn phù HSS">
          {[
            ['0', '0 · Không có', 'Không có nốt sẩn phù'],
            ['1', '1 · Nhẹ', 'Dưới 20 nốt / 24h'],
            ['2', '2 · Trung bình', '20 – 50 nốt / 24h'],
            ['3', '3 · Nhiều', 'Trên 50 nốt hoặc mảng lớn'],
          ].map(([val, title, desc]) => (
            <button
              key={`hss-card-${val}`}
              type="button"
              aria-pressed={currentHss === val}
              className={`uas-severity-card ${currentHss === val ? 'uas-severity-card--active' : ''}`}
              onClick={() => updateDraftScores({ hss: val })}
            >
              <strong>{title}</strong>
              <small style={{ fontSize: '0.73rem', color: 'var(--dm-text-muted)' }}>{desc}</small>
            </button>
          ))}
        </div>
      </div>
      <input type="hidden" name="iss" value={currentIss} />
      <div className="uas-field-block">
        <span className="emr-field__label">Điểm ngứa (ISS · 0–3)</span>
        <div className="uas-severity-cards" role="group" aria-label="Chọn mức độ ngứa ISS">
          {[
            ['0', '0 · Không ngứa', 'Sinh hoạt hoàn toàn bình thường'],
            ['1', '1 · Ngứa nhẹ', 'Có ngứa nhưng không gây khó chịu'],
            ['2', '2 · Ngứa vừa', 'Khó chịu nhưng chưa mất ngủ'],
            ['3', '3 · Ngứa nặng', 'Ảnh hưởng sinh hoạt và giấc ngủ'],
          ].map(([val, title, desc]) => (
            <button
              key={`iss-card-${val}`}
              type="button"
              aria-pressed={currentIss === val}
              className={`uas-severity-card ${currentIss === val ? 'uas-severity-card--active' : ''}`}
              onClick={() => updateDraftScores({ iss: val })}
            >
              <strong>{title}</strong>
              <small style={{ fontSize: '0.73rem', color: 'var(--dm-text-muted)' }}>{desc}</small>
            </button>
          ))}
        </div>
      </div>
      <label htmlFor={`${id}-medication-status`}>Trạng thái dùng thuốc hôm nay (tùy chọn)<select
        id={`${id}-medication-status`}
        name="medication_status"
        value={currentMedicationStatus}
        onChange={(event) => updateDraftScores({ medicationStatus: event.target.value })}
      >
        <option value="">Chưa ghi nhận trạng thái dùng thuốc</option>
        <option value="KHONG_DUNG_THUOC">Không dùng thuốc</option>
        <option value="DUNG_THUOC_DEU">Dùng thuốc đều</option>
        <option value="DUNG_THUOC_KHONG_DEU">Dùng thuốc không đều</option>
      </select></label>
      <label htmlFor={`${id}-cycle`}>Chu kỳ UAS7 (tùy chọn)
        <select
          id={`${id}-cycle`}
          name="cycle_id"
          value={effectiveSelectedCycleId}
          onChange={(event) => {
            const nextVal = event.target.value
            const nextItem = selectableCycles.find((item) => String(item.ma_chu_ky) === nextVal) || null
            setCycleChoice({ value: nextVal, item: nextItem, explicit: true, day })
          }}
        >
          <option value="">Không gắn chu kỳ (lưu điểm ngày độc lập)</option>
          {selectableCycles.map((item) => <option key={item.ma_chu_ky} value={item.ma_chu_ky}>Chu kỳ #{item.ma_chu_ky} ({item.ngay_bat_dau} → {item.ngay_ket_thuc})</option>)}
        </select>
      </label>
      {cyclesLoading && <p role="status">Đang tải danh sách chu kỳ UAS7…</p>}
      {!cyclesLoading && cyclesError && <div role="alert" className="error">
        <p>Không tải được danh sách chu kỳ UAS7: {cyclesError}</p>
        {(typeof cyclesState?.retry === 'function' || typeof cyclesState?.refetch === 'function') && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setErrorState({ text: '', day })
              if (typeof cyclesState.retry === 'function') cyclesState.retry()
              else cyclesState.refetch()
            }}
          >
            Thử lại tải chu kỳ
          </button>
        )}
        <label htmlFor={`${id}-confirm-unlinked`}>
          <input
            id={`${id}-confirm-unlinked`}
            type="checkbox"
            name="confirm_unlinked_on_error"
            checked={confirmUnlinkedOnError}
            onChange={(event) => setConfirmUnlinkedState({ checked: event.target.checked, day })}
          />
          Tôi chọn lưu điểm ngày độc lập (không gắn chu kỳ) dù chưa tải được danh sách chu kỳ
        </label>
      </div>}
      {!cyclesLoading && !cyclesError && cyclesState && totalCycles === 0 && (
        <p>Chưa có chu kỳ UAS7 nào được tạo. Bạn có thể tạo chu kỳ 7 ngày ở trên hoặc lưu điểm ngày độc lập.</p>
      )}
      {!cyclesLoading && !cyclesError && cyclesState && totalCycles > 0 && pageEligible.length === 0 && (
        <p>Trang chu kỳ hiện tại không có chu kỳ đang theo dõi phủ ngày {day}.{totalCycles > 20 ? ' Hãy chuyển trang chu kỳ để tìm tiếp.' : ''}</p>
      )}
      {onCyclePageChange && Number.isFinite(totalCycles) && (totalCycles > 20 || cyclePage > 1) && (
        <div className="pagination" aria-label="Phân trang lựa chọn chu kỳ UAS7">
          <button type="button" className="secondary" disabled={cyclePage <= 1 || cyclesLoading} onClick={() => onCyclePageChange(cyclePage - 1)}>Trang chu kỳ trước</button>
          <span>Trang chu kỳ {cyclePage} · {totalCycles} chu kỳ</span>
          <button type="button" className="secondary" disabled={cyclePage * 20 >= totalCycles || cyclesLoading} onClick={() => onCyclePageChange(cyclePage + 1)}>Trang chu kỳ sau</button>
        </div>
      )}
      <button type="submit">Gửi điểm hôm nay</button>
    </fieldset>{error && <p role="alert" className="error">{error}</p>}<MutationStatus mutation={mutation} reload={reload} readback={readback} />
  </form><button className="secondary" type="button" onClick={changeRecord} disabled={mutation.pending || mutation.requiresReadback}>Chọn hồ sơ khác</button></div>
}
