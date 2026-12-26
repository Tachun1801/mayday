import { Fragment, useCallback, useEffect, useId, useState } from 'react'
import {
  CINDU_FLAG_KEYS,
  CINDU_SUBTYPE_ITEMS,
  PROVOCATION_TO_CINDU_FIELDS,
  TRIGGER_TO_PROVOCATION,
  WHEAL_MORPHOLOGIES,
  formatEnumDisplay,
  getStandardProvocationMinutes,
  hasCommaToken,
  inferCinduKeyFromProvocationName,
  interpretAect,
  interpretCuQ2ol,
  interpretDlqi,
  interpretUas7,
  interpretUct,
  suggestCsuEndotypeFromLabs,
  toggleCommaToken,
} from '../../shared/ui/clinical-labels.js'
import { useResource } from '../../shared/use-resource.js'
import { hasAllowedAction } from '../auth/session.js'
import { useSession } from '../auth/context.js'
import { ExpressionKindSvg, WhealShapeSvg } from './emr-shapes.jsx'
import { ChipRadioGroup, EmrCard, LabNumberField, ProvenanceTag, VisualRadioCards } from './EmrControls.jsx'
import { ProvocationTimerButton } from './ProvocationTimerButton.jsx'
import {
  computeEmrProgress,
  computePendingLabColumnBadges,
  computeProvenanceDiff,
  generateClinicalSummary,
  revertField,
} from './emr-state.js'

const MAN_STEPS = [
  ['1', 'Khởi phát & Huyết thanh'],
  ['2.1', 'Biểu hiện bệnh'],
  ['2.2', 'Đặc điểm sẩn phù'],
  ['2.3', 'Đặc điểm phù mạch'],
  ['2.4', 'Hoạt động bệnh UAS7'],
  ['2.5', 'Thang điểm PROMs'],
  ['3', 'Bệnh sử đợt trước'],
  ['4', 'Tiền sử cá nhân & GĐ'],
  ['5', 'Khám toàn thân'],
  ['6', 'Dấu hiệu sinh tồn'],
  ['7', 'Cận lâm sàng mạn'],
  ['8', 'Nghiệm pháp kích thích'],
  ['9', 'Chẩn đoán & Kết luận'],
]

const PERSONAL_HISTORY_ITEMS = [
  ['tien_su_co_dia', 'tien_su_co_dia_ghi_ro', 'Bệnh lý cơ địa (viêm mũi dị ứng, hen phế quản, viêm da cơ địa)'],
  ['tien_su_tuyen_giap', 'tien_su_tuyen_giap_ghi_ro', 'Bệnh lý tuyến giáp'],
  ['tien_su_tu_mien', 'tien_su_tu_mien_ghi_ro', 'Bệnh tự miễn hệ thống'],
  ['tien_su_di_ung', 'tien_su_di_ung_ghi_ro', 'Dị ứng thuốc / thức ăn / dị nguyên'],
  ['tien_su_phan_ve', 'tien_su_phan_ve_ghi_ro', 'Tiền sử phản vệ / sốc phản vệ'],
  ['tien_su_viem_nhiem_man', 'tien_su_viem_nhiem_man_ghi_ro', 'Ổ viêm nhiễm mạn tính (TMH, RHM, HP dạ dày)'],
  ['tien_su_benh_khac', 'tien_su_benh_khac_ghi_ro', 'Bệnh nội – ngoại khoa khác'],
]

const ANGIOEDEMA_SITES = [
  ['phu_mi_mat', 'Mi mắt', false],
  ['phu_moi', 'Môi', false],
  ['phu_luoi', 'Lưỡi', false],
  ['phu_vung_mat_khac', 'Vùng mặt khác', false],
  ['phu_thanh_quan', 'Thanh quản (nguy hiểm)', true],
  ['phu_ban_tay', 'Bàn tay', false],
  ['phu_ban_chan', 'Bàn chân', false],
  ['phu_sinh_duc', 'Sinh dục', false],
  ['phu_vi_tri_khac', 'Vị trí khác', false],
]

function addDaysIso(baseIso, days) {
  const base = baseIso && /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso : new Date().toISOString().slice(0, 10)
  const [y, m, d] = base.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

function parseScore(raw, max) {
  if (raw === '' || raw === null || raw === undefined) return null
  const n = Number.parseInt(String(raw), 10)
  if (!Number.isInteger(n) || n < 0 || n > max) return null
  return n
}

export function EmrManSteps({
  draft,
  snapshot = null,
  canEditRecord = false,
  canEditVisit = false,
  activeStep: controlledStep = undefined,
  onStepChange = null,
  showAllSteps: controlledShowAll = undefined,
  onShowAllChange = null,
  hideInlineStepNav = false,
  progress: externalProgress = null,
  onChange,
}) {
  const uid = useId()
  const { session } = useSession()
  const canCatalogs = Boolean(session?.user?.staff_id && hasAllowedAction(session.user, 'catalogs.read'))
  const snapshotProvCatalog = Array.isArray(snapshot?.provocation_catalog) ? snapshot.provocation_catalog : []
  const provCatalog = useResource('/catalogs/provocation-types?page=1&limit=50', {
    enabled: canCatalogs && snapshotProvCatalog.length === 0,
  })
  const provTypes = snapshotProvCatalog.length > 0
    ? snapshotProvCatalog
    : (Array.isArray(provCatalog.data?.items) ? provCatalog.data.items : [])
  const { badgeByColumn: labOrderBadges, hasPendingOrders: hasPendingLabOrders } = computePendingLabColumnBadges(
    snapshot?.lab_requests,
    snapshot?.lab_catalog,
  )
  const aasRecentRows = Array.isArray(snapshot?.chronic?.aas_recent) ? snapshot.chronic.aas_recent : []
  const selectedVisitRow = (Array.isArray(snapshot?.visits) ? snapshot.visits : [])
    .find((v) => String(v.ma_phien_kham) === String(draft?.visitId)) || null
  const persistedAas7 = selectedVisitRow?.chi_tiet?.diem_aas7 ?? null

  const [internalStep, setInternalStep] = useState('1')
  const [internalShowAll, setInternalShowAll] = useState(Boolean(controlledShowAll))
  const [lesionTab, setLesionTab] = useState('KHONG_DUNG_THUOC')

  const step = controlledStep !== undefined ? controlledStep : internalStep
  const showAll = controlledShowAll !== undefined ? controlledShowAll : internalShowAll
  const selectStep = useCallback((nextStepOrFn) => {
    const nextVal = typeof nextStepOrFn === 'function' ? nextStepOrFn(step) : nextStepOrFn
    if (controlledStep === undefined) setInternalStep(nextVal)
    onStepChange?.(nextVal)
  }, [controlledStep, step, onStepChange])
  const updateShowAll = useCallback((nextOrFn) => {
    const nextVal = typeof nextOrFn === 'function' ? nextOrFn(showAll) : nextOrFn
    if (controlledShowAll === undefined) setInternalShowAll(nextVal)
    onShowAllChange?.(nextVal)
  }, [controlledShowAll, showAll, onShowAllChange])

  const progress = externalProgress || computeEmrProgress(draft)
  const stepStats = progress?.clinical?.steps || {}
  const clinicalFilled = progress?.clinical?.filled || 0
  const clinicalTotal = progress?.clinical?.total || 0
  const clinicalPercent = progress?.clinical?.percent || 0

  const expr = draft?.record?.detail?.bieu_hien_qua_trinh_benh || ''
  const skipWheal = expr === 'Chi phu mach'
  const skipAngio = expr === 'Chi san phu'

  const activeStepKeys = MAN_STEPS
    .map(([k]) => k)
    .filter((k) => !(k === '2.2' && skipWheal) && !(k === '2.3' && skipAngio))

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!event.altKey) return
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      updateShowAll(false)
      const idx = activeStepKeys.indexOf(step)
      const nextIdx = idx === -1
        ? 0
        : (event.key === 'ArrowRight'
          ? Math.min(activeStepKeys.length - 1, idx + 1)
          : Math.max(0, idx - 1))
      selectStep(activeStepKeys[nextIdx])
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeStepKeys, step, selectStep, updateShowAll])

  const hasPatientSelfReport = Boolean(
    snapshot?.history?.personal_history
    || draft?.baseline?.record?.common?.thoi_gian_khoi_phat_tuan,
  )
  const provenance = computeProvenanceDiff(draft, draft?.baseline, hasPatientSelfReport)
  const handleRevert = (dotPath) => onChange((prev) => revertField(prev, dotPath))

  const setRecCommon = (field, val) => onChange((prev) => ({
    ...prev,
    record: { ...prev.record, common: { ...prev.record.common, [field]: val } },
  }))
  const setRecDetail = (field, val) => onChange((prev) => ({
    ...prev,
    record: { ...prev.record, detail: { ...prev.record.detail, [field]: val } },
  }))
  const setVisCommon = (field, val) => onChange((prev) => ({
    ...prev,
    visit: { ...prev.visit, common: { ...prev.visit.common, [field]: val } },
  }))
  const setVisDetail = (field, val) => onChange((prev) => ({
    ...prev,
    visit: { ...prev.visit, detail: { ...prev.visit.detail, [field]: val } },
  }))
  const setPersonal = (field, val) => onChange((prev) => ({
    ...prev,
    history: {
      ...prev.history,
      personal_history: { ...prev.history.personal_history, [field]: val },
    },
  }))
  const setPrevEp = (field, val) => onChange((prev) => ({
    ...prev,
    history: {
      ...prev.history,
      previous_episodes: { ...prev.history.previous_episodes, [field]: val },
    },
  }))
  const setVitals = (field, val) => onChange((prev) => ({
    ...prev,
    vitals: { ...prev.vitals, [field]: val },
  }))
  const setUas = (field, val) => onChange((prev) => ({
    ...prev,
    uasAssessment: { ...prev.uasAssessment, [field]: val },
  }))
  const setProms = (field, val) => onChange((prev) => ({
    ...prev,
    proms: { ...prev.proms, [field]: val },
  }))
  const setLabCommon = (field, val) => onChange((prev) => ({
    ...prev,
    labResult: { ...prev.labResult, result: { ...prev.labResult.result, [field]: val } },
  }))
  const setLabDetail = (field, val) => onChange((prev) => ({
    ...prev,
    labResult: { ...prev.labResult, detail: { ...prev.labResult.detail, [field]: val } },
  }))

  function updateWhealRow(medState, shapeCode, patch) {
    const key = `${medState}::${shapeCode}`
    onChange((prev) => {
      const existing = prev.lesionMatrix?.[key] || {
        checked: false,
        kich_thuoc: '',
        thoi_gian_ton_tai: '',
        so_luong: '',
        vi_tri: '',
      }
      return {
        ...prev,
        lesionMatrix: {
          ...prev.lesionMatrix,
          [key]: { ...existing, ...patch },
        },
      }
    })
  }

  function copyLesionsAToB() {
    onChange((prev) => {
      const nextMatrix = { ...(prev.lesionMatrix || {}) }
      for (const m of WHEAL_MORPHOLOGIES) {
        const src = nextMatrix[`KHONG_DUNG_THUOC::${m.code}`]
        if (src) {
          nextMatrix[`CO_DUNG_THUOC::${m.code}`] = { ...src }
        } else {
          delete nextMatrix[`CO_DUNG_THUOC::${m.code}`]
        }
      }
      return { ...prev, lesionMatrix: nextMatrix }
    })
    setLesionTab('CO_DUNG_THUOC')
  }

  const latestCycleSummary = snapshot?.chronic?.latest_uas_cycle_summary ?? snapshot?.latest_uas_cycle_summary ?? null

  function prefillUasFromCycleSummary() {
    const cycle = latestCycleSummary
    if (!cycle?.theo_nhom_thuoc) return
    const g = cycle.theo_nhom_thuoc
    onChange((prev) => ({
      ...prev,
      uasAssessment: {
        ...prev.uasAssessment,
        du_du_lieu_7_ngay: Boolean(cycle.du_7_ngay_hop_le_trong_ho_so),
        hss7_san_phu_khong_dung_thuoc: g.KHONG_DUNG_THUOC?.tong_hss != null ? String(g.KHONG_DUNG_THUOC.tong_hss) : prev.uasAssessment.hss7_san_phu_khong_dung_thuoc,
        iss7_ngua_khong_dung_thuoc: g.KHONG_DUNG_THUOC?.tong_iss != null ? String(g.KHONG_DUNG_THUOC.tong_iss) : prev.uasAssessment.iss7_ngua_khong_dung_thuoc,
        hss7_san_phu_dung_thuoc_deu: g.DUNG_THUOC_DEU?.tong_hss != null ? String(g.DUNG_THUOC_DEU.tong_hss) : prev.uasAssessment.hss7_san_phu_dung_thuoc_deu,
        iss7_ngua_dung_thuoc_deu: g.DUNG_THUOC_DEU?.tong_iss != null ? String(g.DUNG_THUOC_DEU.tong_iss) : prev.uasAssessment.iss7_ngua_dung_thuoc_deu,
        hss7_san_phu_dung_thuoc_khong_deu: g.DUNG_THUOC_KHONG_DEU?.tong_hss != null ? String(g.DUNG_THUOC_KHONG_DEU.tong_hss) : prev.uasAssessment.hss7_san_phu_dung_thuoc_khong_deu,
        iss7_ngua_dung_thuoc_khong_deu: g.DUNG_THUOC_KHONG_DEU?.tong_iss != null ? String(g.DUNG_THUOC_KHONG_DEU.tong_iss) : prev.uasAssessment.iss7_ngua_dung_thuoc_khong_deu,
      },
    }))
  }

  const positiveProvItems = (draft?.provocation?.items || [])
    .filter((item) => item?.ket_qua === 'Duong tinh')
    .map((item) => {
      const matchedType = provTypes.find((pt) => String(pt.ma_nghiem_phap) === String(item.loai_nghiem_phap)) || null
      const testName = matchedType?.ten_nghiem_phap
        || String(item.can_nguyen_khac_ten || '').trim()
        || `Nghiệm pháp #${item.loai_nghiem_phap}`
      const cinduKey = inferCinduKeyFromProvocationName(testName)
      return { item, testName, cinduKey }
    })

  const labEndotypeHint = suggestCsuEndotypeFromLabs({
    asst: draft?.labResult?.detail?.test_huyet_thanh_tu_than,
    bat: draft?.labResult?.detail?.bat_ket_qua,
    totalIge: draft?.labResult?.result?.ige_toan_phan,
    antiTpo: draft?.labResult?.detail?.anti_tpo,
  })

  function handleSelectMainDiagnosis(val) {
    onChange((prev) => {
      const nextDetail = { ...prev.record.detail, chan_doan_chinh: val }
      if (!['CSU', 'CSU + CIndU'].includes(val)) {
        nextDetail.phan_nhom_csu = ''
      }
      if (!['CIndU', 'CSU + CIndU'].includes(val)) {
        for (const flagKey of CINDU_FLAG_KEYS) {
          if (nextDetail[flagKey] === true) {
            nextDetail[flagKey] = null
          }
        }
        nextDetail.may_day_cam_ung_khac_ghi_ro = ''
      }
      return {
        ...prev,
        record: { ...prev.record, detail: nextDetail },
      }
    })
  }

  function applyPositiveProvocationsToCindu() {
    if (!positiveProvItems.length) return
    onChange((prev) => {
      const nextDetail = { ...prev.record.detail }
      for (const { testName, cinduKey } of positiveProvItems) {
        const mapping = cinduKey ? PROVOCATION_TO_CINDU_FIELDS[cinduKey] : null
        if (mapping) {
          nextDetail[mapping.flagField] = true
          if (mapping.detailText) {
            const cur = String(nextDetail.may_day_cam_ung_khac_ghi_ro || '').trim()
            if (!cur.toLowerCase().includes(mapping.detailText.toLowerCase())) {
              nextDetail.may_day_cam_ung_khac_ghi_ro = cur ? `${cur}; ${mapping.detailText}` : mapping.detailText
            }
          }
        } else {
          nextDetail.may_day_cam_ung_khac = true
          const cur = String(nextDetail.may_day_cam_ung_khac_ghi_ro || '').trim()
          if (!cur.toLowerCase().includes(testName.toLowerCase())) {
            nextDetail.may_day_cam_ung_khac_ghi_ro = cur ? `${cur}; ${testName}` : testName
          }
        }
      }
      if (!nextDetail.chan_doan_chinh || nextDetail.chan_doan_chinh === 'Phu mach don thuan') {
        nextDetail.chan_doan_chinh = 'CIndU'
        nextDetail.phan_nhom_csu = ''
      } else if (nextDetail.chan_doan_chinh === 'CSU') {
        nextDetail.chan_doan_chinh = 'CSU + CIndU'
      }
      return {
        ...prev,
        record: { ...prev.record, detail: nextDetail },
      }
    })
  }

  const visible = (k) => showAll || step === k

  const uasCols = [
    ['khong_dung_thuoc', 'Không dùng thuốc', 'hss7_san_phu_khong_dung_thuoc', 'iss7_ngua_khong_dung_thuoc'],
    ['dung_thuoc_deu', 'Dùng thuốc đều', 'hss7_san_phu_dung_thuoc_deu', 'iss7_ngua_dung_thuoc_deu'],
    ['dung_thuoc_khong_deu', 'Dùng thuốc không đều', 'hss7_san_phu_dung_thuoc_khong_deu', 'iss7_ngua_dung_thuoc_khong_deu'],
  ]

  const uctInterp = interpretUct(parseScore(draft?.proms?.uct_diem, 16))
  const aectInterp = interpretAect(parseScore(draft?.proms?.aect_diem, 16))
  const dlqiInterp = interpretDlqi(parseScore(draft?.proms?.dlqi_diem, 30))
  const cuqInterp = interpretCuQ2ol(draft?.proms?.cu_q2ol_diem)

  const activeStops = Array.isArray(snapshot?.prescriptions)
    ? snapshot.prescriptions
        .filter((rx) => rx.trang_thai_don === 'DANG_DIEU_TRI')
        .flatMap((rx) => rx.stop_instructions || [])
    : []

const MAN_STEP_GROUPS = {
  1: 'Bệnh sử & Triệu chứng',
  3: 'Tiền sử & Khám',
  7: 'CLS & Kết luận',
}

  const countNoDrug = WHEAL_MORPHOLOGIES.filter((m) => draft?.lesionMatrix?.[`KHONG_DUNG_THUOC::${m.code}`]?.checked).length
  const countWithDrug = WHEAL_MORPHOLOGIES.filter((m) => draft?.lesionMatrix?.[`CO_DUNG_THUOC::${m.code}`]?.checked).length

  return (
    <div className="emr-steps-layout">
      <div className="emr-stepper" role="navigation" aria-label="Tiến độ các bước bệnh án mày đay mạn tính">
        <div className="emr-stepbar">
          <div className="emr-stepbar__meta tabular-nums">
            <span>Đã nhập {clinicalFilled}/{clinicalTotal} mục</span>
            <strong>{clinicalPercent}%</strong>
          </div>
          <div className="emr-stepbar__track" aria-hidden="true">
            <div className="emr-stepbar__fill" style={{ width: `${clinicalPercent}%` }} />
          </div>
        </div>

        {MAN_STEPS.map(([k, label]) => {
          const isSkipped = (k === '2.2' && skipWheal) || (k === '2.3' && skipAngio)
          const isActive = !showAll && step === k
          const isSub = k.includes('.')
          const groupLabel = MAN_STEP_GROUPS[k]
          const stat = stepStats[k]
          const dotClass = isSkipped
            ? 'emr-step-dot--skip'
            : (stat?.complete ? 'emr-step-dot--full' : (stat?.filled > 0 ? 'emr-step-dot--part' : ''))
          return (
            <Fragment key={k}>
              {groupLabel && <div className="emr-stepper__group">{groupLabel}</div>}
              <button
                type="button"
                disabled={isSkipped}
                className={`emr-step-pill ${isSub ? 'emr-step-pill--sub' : ''} ${isActive ? 'emr-step-pill--active' : ''} ${isSkipped ? 'emr-step-pill--skipped' : ''}`}
                onClick={() => {
                  updateShowAll(false)
                  selectStep(k)
                }}
              >
                <span className={`emr-step-dot ${dotClass}`} aria-hidden="true" />
                <span className="emr-step-num">{k}</span>
                <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
                {isSkipped ? (
                  <span className="emr-step-pill__skip-tag">Bỏ qua</span>
                ) : (stat && stat.total > 0 && (
                  <span className="emr-step-count tabular-nums">{stat.filled}/{stat.total}</span>
                ))}
              </button>
            </Fragment>
          )
        })}
        <button
          type="button"
          className="secondary emr-stepper__toggle"
          onClick={() => updateShowAll((v) => !v)}
        >
          {showAll ? 'Xem từng bước' : 'Mở toàn bộ 9 bước'}
        </button>
      </div>

      <div className="emr-steps-content">
      {draft.visit.detail.phu_thanh_quan === true && (
        <div className="emr-alert emr-alert--danger" role="alert">
          <strong>🚨 CẢNH BÁO ĐỎ: Ghi nhận phù thanh quản!</strong> Nguy cơ tắc nghẽn đường thở cấp tính — cần đánh giá SpO2, khàn tiếng, thở rít và chuẩn bị quy trình xử trí cấp cứu phản vệ / phù mạch đường thở ngay lập tức.
        </div>
      )}

      {visible('1') && (
        <EmrCard
          number="1"
          title="Thời gian khởi phát & Lưu huyết thanh"
          filledCount={stepStats['1']?.filled}
          totalCount={stepStats['1']?.total}
        >
          <div className="emr-grid-3">
            <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
              <label htmlFor={`${uid}-onset`} className="emr-field">
                <span className="emr-field__label">
                  Thời gian từ khi khởi phát (tuần)
                  <ProvenanceTag path="record.common.thoi_gian_khoi_phat_tuan" provenance={provenance} onRevert={handleRevert} disabled={!canEditRecord} />
                </span>
                <input
                  id={`${uid}-onset`}
                  type="text"
                  inputMode="decimal"
                  value={draft.record.common.thoi_gian_khoi_phat_tuan || ''}
                  onChange={(e) => setRecCommon('thoi_gian_khoi_phat_tuan', e.target.value)}
                  placeholder="VD: 8.00 (≥ 6 tuần = mạn tính)"
                />
              </label>
            </fieldset>

            <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
              <div className="emr-field">
                <span className="emr-field__label">
                  Đã điều trị trước lần khám này
                  <ProvenanceTag path="record.common.da_dieu_tri_truoc_kham" provenance={provenance} onRevert={handleRevert} disabled={!canEditRecord} />
                </span>
                <ChipRadioGroup
                  ariaLabel="Đã điều trị trước khám"
                  disabled={!canEditRecord}
                  value={draft.record.common.da_dieu_tri_truoc_kham}
                  onChange={(val) => setRecCommon('da_dieu_tri_truoc_kham', val)}
                  options={[{ value: true, label: 'Đã dùng thuốc' }, { value: false, label: 'Chưa điều trị' }]}
                />
              </div>
            </fieldset>

            <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
              <div className="emr-field">
                <span className="emr-field__label">Lưu mẫu huyết thanh phiên này</span>
                <ChipRadioGroup
                  ariaLabel="Lưu huyết thanh"
                  disabled={!canEditVisit}
                  value={draft.visit.common.luu_huyet_thanh}
                  onChange={(val) => setVisCommon('luu_huyet_thanh', val)}
                  options={[{ value: true, label: 'Có lưu' }, { value: false, label: 'Không lưu' }]}
                />
              </div>
            </fieldset>
          </div>
        </EmrCard>
      )}

      {visible('2.1') && (
        <EmrCard
          number="2.1"
          title="Biểu hiện trong quá trình bệnh"
          filledCount={stepStats['2.1']?.filled}
          totalCount={stepStats['2.1']?.total}
        >
          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
            <VisualRadioCards
              ariaLabel="Biểu hiện trong quá trình bệnh"
              disabled={!canEditRecord}
              value={expr}
              onChange={(val) => setRecDetail('bieu_hien_qua_trinh_benh', val)}
              options={[
                { value: 'Chi san phu', label: 'Chỉ có sẩn phù', hint: 'Bỏ qua bước 2.3 (phù mạch)', svg: <ExpressionKindSvg kind="Chi san phu" /> },
                { value: 'Chi phu mach', label: 'Chỉ có phù mạch', hint: 'Bỏ qua bước 2.2 (sẩn phù)', svg: <ExpressionKindSvg kind="Chi phu mach" /> },
                { value: 'San phu + phu mach', label: 'Sẩn phù kết hợp phù mạch', hint: 'Đánh giá đầy đủ cả 2.2 và 2.3', svg: <ExpressionKindSvg kind="San phu + phu mach" /> },
              ]}
            />
          </fieldset>
        </EmrCard>
      )}

      {visible('2.2') && !skipWheal && (
        <EmrCard
          number="2.2"
          title="Đặc điểm sẩn phù & 8 hình thái SVG"
          filledCount={stepStats['2.2']?.filled}
          totalCount={stepStats['2.2']?.total}
        >

          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-3" style={{ marginBottom: '0.9rem' }}>
              <div className="emr-field">
                <span className="emr-field__label">Hiện tại trên da có sẩn phù</span>
                <ChipRadioGroup
                  ariaLabel="Hiện tại có sẩn phù"
                  disabled={!canEditVisit}
                  value={draft.visit.detail.hien_tai_co_san_phu}
                  onChange={(val) => setVisDetail('hien_tai_co_san_phu', val)}
                  options={[{ value: true, label: 'Đang có sẩn phù' }, { value: false, label: 'Hiện không có' }]}
                />
              </div>

              <label htmlFor={`${uid}-yeu-to-nang`} className="emr-field">
                <span className="emr-field__label">Yếu tố kích thích / làm nặng sẩn phù</span>
                <input
                  id={`${uid}-yeu-to-nang`}
                  value={draft.visit.detail.yeu_to_lam_nang_sa_phu || ''}
                  onChange={(e) => setVisDetail('yeu_to_lam_nang_sa_phu', e.target.value)}
                  placeholder="VD: Gãi / chà xát, Lạnh, Ra mồ hôi, NSAIDs…"
                />
              </label>

              <label htmlFor={`${uid}-hoan-canh-sp`} className="emr-field">
                <span className="emr-field__label">Hoàn cảnh / thời điểm xuất hiện trong ngày</span>
                <input
                  id={`${uid}-hoan-canh-sp`}
                  value={draft.visit.detail.hoan_canh_xuat_hien_san_phu || ''}
                  onChange={(e) => setVisDetail('hoan_canh_xuat_hien_san_phu', e.target.value)}
                  placeholder="VD: Chiều tối, ban đêm, sau tắm…"
                />
              </label>
            </div>

            <div className="emr-field" style={{ marginBottom: '0.85rem' }}>
              <span className="emr-field__label">Chọn nhanh yếu tố vật lý nghi ngờ (bấm để chọn, bấm lại để bỏ chọn — đối chiếu test kích thích Bước 8):</span>
              <div className="emr-chip-group">
                {Object.entries(TRIGGER_TO_PROVOCATION).map(([triggerName, info]) => {
                  const activeTrigger = hasCommaToken(draft.visit.detail.yeu_to_lam_nang_sa_phu, triggerName)
                  return (
                    <button
                      key={triggerName}
                      type="button"
                      aria-pressed={activeTrigger}
                      className={`emr-chip emr-chip--check ${activeTrigger ? 'emr-chip--selected' : ''}`}
                      disabled={!canEditVisit}
                      onClick={() => setVisDetail('yeu_to_lam_nang_sa_phu', toggleCommaToken(draft.visit.detail.yeu_to_lam_nang_sa_phu, triggerName))}
                    >
                      <span className="emr-chip__indicator emr-chip__indicator--check" aria-hidden="true" />
                      <span>{triggerName} → {info.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.55rem' }}>
              <div className="emr-chip-group" role="tablist" aria-label="Chế độ dùng thuốc của bảng hình thái sẩn phù">
                <button
                  type="button"
                  className={`emr-chip ${lesionTab === 'KHONG_DUNG_THUOC' ? 'emr-chip--selected' : ''}`}
                  onClick={() => setLesionTab('KHONG_DUNG_THUOC')}
                >
                  A. Khi KHÔNG dùng thuốc ({countNoDrug})
                </button>
                <button
                  type="button"
                  className={`emr-chip ${lesionTab === 'CO_DUNG_THUOC' ? 'emr-chip--selected' : ''}`}
                  onClick={() => setLesionTab('CO_DUNG_THUOC')}
                >
                  B. Khi CÓ dùng thuốc ({countWithDrug})
                </button>
              </div>
              <button type="button" className="secondary" disabled={!canEditVisit} onClick={copyLesionsAToB}>
                ⧉ Sao chép A → B
              </button>
            </div>

            <div className="table-scroll">
              <table className="emr-matrix-table">
                <thead>
                  <tr>
                    <th>Chọn</th>
                    <th>Hình thái sẩn phù</th>
                    <th>Kích thước TB (mm)</th>
                    <th>Tồn tại mỗi nốt (giờ)</th>
                    <th>Số lượng nốt</th>
                    <th>Vị trí ưu thế</th>
                  </tr>
                </thead>
                <tbody>
                  {WHEAL_MORPHOLOGIES.map((morph) => {
                    const row = draft.lesionMatrix?.[`${lesionTab}::${morph.code}`] || {
                      checked: false,
                      kich_thuoc: '',
                      thoi_gian_ton_tai: '',
                      so_luong: '',
                      vi_tri: '',
                    }
                    return (
                      <tr key={`${lesionTab}-${morph.code}`} className={!row.checked ? 'emr-trow--off' : ''}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${morph.title}`}
                            checked={Boolean(row.checked)}
                            onChange={(e) => updateWhealRow(lesionTab, morph.code, { checked: e.target.checked })}
                          />
                        </td>
                        <td>
                          <div className="emr-shape-cell">
                            <WhealShapeSvg shapeKey={morph.key} />
                            <div>
                              <strong>{morph.title}</strong>
                              <div style={{ fontSize: '0.74rem', color: 'var(--dm-text-muted)' }}>{morph.subtitle}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={!row.checked}
                            value={row.kich_thuoc}
                            onChange={(e) => updateWhealRow(lesionTab, morph.code, { kich_thuoc: e.target.value })}
                            placeholder="mm"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={!row.checked}
                            value={row.thoi_gian_ton_tai}
                            onChange={(e) => updateWhealRow(lesionTab, morph.code, { thoi_gian_ton_tai: e.target.value })}
                            placeholder="giờ"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            disabled={!row.checked}
                            value={row.so_luong}
                            onChange={(e) => updateWhealRow(lesionTab, morph.code, { so_luong: e.target.value })}
                            placeholder="số nốt"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            disabled={!row.checked}
                            value={row.vi_tri}
                            onChange={(e) => updateWhealRow(lesionTab, morph.code, { vi_tri: e.target.value })}
                            placeholder="VD: Thân mình, tứ chi"
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('2.3') && !skipAngio && (
        <EmrCard
          number="2.3"
          title="Đặc điểm phù mạch (Angioedema)"
          filledCount={stepStats['2.3']?.filled}
          totalCount={stepStats['2.3']?.total}
        >

          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-field" style={{ marginBottom: '0.85rem' }}>
              <span className="emr-field__label">Vị trí phù mạch ghi nhận</span>
              <div className="emr-chip-group">
                {ANGIOEDEMA_SITES.map(([fieldKey, label, isDanger]) => {
                  const active = draft.visit.detail[fieldKey] === true
                  return (
                    <button
                      key={fieldKey}
                      type="button"
                      aria-pressed={active}
                      className={`emr-chip emr-chip--check ${active ? 'emr-chip--selected' : ''} ${isDanger ? 'emr-chip--danger' : ''}`}
                      onClick={() => setVisDetail(fieldKey, !active)}
                    >
                      <span className="emr-chip__indicator emr-chip__indicator--check" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {draft.visit.detail.phu_vi_tri_khac === true && (
              <label htmlFor={`${uid}-phu-khac`} className="emr-field" style={{ marginBottom: '0.85rem' }}>
                <span className="emr-field__label">Ghi rõ vị trí phù mạch khác</span>
                <input
                  id={`${uid}-phu-khac`}
                  value={draft.visit.detail.phu_vi_tri_khac_ghi_ro || ''}
                  onChange={(e) => setVisDetail('phu_vi_tri_khac_ghi_ro', e.target.value)}
                />
              </label>
            )}

            <div className="emr-grid-3">
              <label htmlFor={`${uid}-pm-dot`} className="emr-field">
                <span className="emr-field__label">Số lần phù mạch trong đợt này</span>
                <input
                  id={`${uid}-pm-dot`}
                  type="number"
                  min={0}
                  value={draft.visit.detail.so_lan_phu_mach_dot_nay || ''}
                  onChange={(e) => setVisDetail('so_lan_phu_mach_dot_nay', e.target.value)}
                />
              </label>
              <label htmlFor={`${uid}-pm-kdt`} className="emr-field">
                <span className="emr-field__label">Thời gian tồn tại khi KHÔNG dùng thuốc</span>
                <input
                  id={`${uid}-pm-kdt`}
                  value={draft.visit.detail.thoi_gian_ton_tai_phu_mach_khong_dung_thuoc || ''}
                  onChange={(e) => setVisDetail('thoi_gian_ton_tai_phu_mach_khong_dung_thuoc', e.target.value)}
                  placeholder="VD: 48–72 giờ"
                />
              </label>
              <label htmlFor={`${uid}-pm-cdt`} className="emr-field">
                <span className="emr-field__label">Thời gian tồn tại khi CÓ dùng thuốc</span>
                <input
                  id={`${uid}-pm-cdt`}
                  value={draft.visit.detail.thoi_gian_ton_tai_phu_mach_co_dung_thuoc || ''}
                  onChange={(e) => setVisDetail('thoi_gian_ton_tai_phu_mach_co_dung_thuoc', e.target.value)}
                  placeholder="VD: 24 giờ"
                />
              </label>
            </div>
          </fieldset>

          {(aasRecentRows.length > 0 || persistedAas7 != null) && (
            <div
              style={{
                marginTop: '0.95rem',
                padding: '0.7rem 0.85rem',
                borderRadius: '8px',
                border: '1px solid var(--dm-border)',
                background: 'var(--dm-surface-subtle)',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: aasRecentRows.length > 0 ? '0.55rem' : 0 }}>
                <strong style={{ fontSize: '0.84rem' }}>Nhật ký Phù mạch Hàng ngày AAS (0–12/ngày · Chỉ đọc)</strong>
                {persistedAas7 != null && (
                  <span className="emr-metric-pill emr-metric-pill--info tabular-nums">
                    Điểm AAS7 lưu trữ trong phiên (chỉ đọc): {persistedAas7} / 105
                  </span>
                )}
              </div>
              {aasRecentRows.length > 0 && (
                <div className="table-scroll">
                  <table className="emr-matrix-table tabular-nums">
                    <thead>
                      <tr>
                        <th>Ngày theo dõi</th>
                        <th>Đợt sưng phù</th>
                        <th>Khung giờ</th>
                        <th>Điểm AAS ngày</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aasRecentRows.slice(0, 7).map((row) => (
                        <tr key={row.ma_nhat_ky_aas || row.ngay_theo_doi}>
                          <td>{row.ngay_theo_doi}</td>
                          <td>{row.co_dot_sung_phu ? 'Có sưng phù' : 'Không sưng phù'}</td>
                          <td>{row.thoi_diem_xuat_hien || '—'}</td>
                          <td>
                            <strong>{row.diem_aas_ngay ?? 0} / 12</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </EmrCard>
      )}

      {visible('2.4') && (
        <EmrCard
          number="2.4"
          title="Đánh giá mức độ hoạt động bệnh UAS7 (7 ngày)"
          filledCount={stepStats['2.4']?.filled}
          totalCount={stepStats['2.4']?.total}
          headerRight={latestCycleSummary && canEditVisit ? (
            <button type="button" className="secondary" onClick={prefillUasFromCycleSummary}>
              ⬇ Nạp từ chu kỳ nhật ký BN (#{latestCycleSummary.cycle_id})
            </button>
          ) : null}
        >

          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="table-scroll">
              <table className="emr-matrix-table tabular-nums">
                <thead>
                  <tr>
                    <th>Thành phần điểm (7 ngày)</th>
                    {uasCols.map(([colKey, colTitle]) => (
                      <th key={colKey}>{colTitle}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>HSS7 – Sẩn phù (0–21)</strong></td>
                    {uasCols.map(([colKey, colTitle, hKey]) => (
                      <td key={colKey}>
                        <input
                          type="number"
                          min={0}
                          max={21}
                          aria-label={`HSS7 – Sẩn phù (${colTitle})`}
                          value={draft.uasAssessment[hKey] ?? ''}
                          onChange={(e) => setUas(hKey, e.target.value)}
                          placeholder="0..21"
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>ISS7 – Ngứa (0–21)</strong></td>
                    {uasCols.map(([colKey, colTitle, , iKey]) => (
                      <td key={colKey}>
                        <input
                          type="number"
                          min={0}
                          max={21}
                          aria-label={`ISS7 – Ngứa (${colTitle})`}
                          value={draft.uasAssessment[iKey] ?? ''}
                          onChange={(e) => setUas(iKey, e.target.value)}
                          placeholder="0..21"
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td><strong>Tổng UAS7 (/42)</strong></td>
                    {uasCols.map(([colKey, , hKey, iKey]) => {
                      const h = parseScore(draft.uasAssessment[hKey], 21)
                      const i = parseScore(draft.uasAssessment[iKey], 21)
                      const hasVal = h !== null || i !== null
                      const total = hasVal ? (h ?? 0) + (i ?? 0) : null
                      const interp = total !== null ? interpretUas7(total) : null
                      return (
                        <td key={colKey}>
                          {total !== null ? (
                            <span className={`emr-metric-pill emr-metric-pill--${interp?.tone || 'info'}`}>
                              {total} / 42 · {interp?.text || ''}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--dm-text-muted)' }}>— / 42</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('2.5') && (
        <EmrCard
          number="2.5"
          title="Thang điểm kiểm soát bệnh & Chất lượng cuộc sống (PROMs)"
          filledCount={stepStats['2.5']?.filled}
          totalCount={stepStats['2.5']?.total}
        >
          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-4">
              <label htmlFor={`${uid}-uct`} className="emr-field">
                <span className="emr-field__label">
                  UCT (0–16)
                  {uctInterp && <span className={`emr-metric-pill emr-metric-pill--${uctInterp.tone}`}>{uctInterp.text}</span>}
                </span>
                <input id={`${uid}-uct`} type="number" min={0} max={16} value={draft.proms.uct_diem || ''} onChange={(e) => setProms('uct_diem', e.target.value)} />
              </label>

              <label htmlFor={`${uid}-aect`} className="emr-field">
                <span className="emr-field__label">
                  AE-CT (0–16)
                  {aectInterp && <span className={`emr-metric-pill emr-metric-pill--${aectInterp.tone}`}>{aectInterp.text}</span>}
                </span>
                <input id={`${uid}-aect`} type="number" min={0} max={16} value={draft.proms.aect_diem || ''} onChange={(e) => setProms('aect_diem', e.target.value)} />
              </label>

              <label htmlFor={`${uid}-dlqi`} className="emr-field">
                <span className="emr-field__label">
                  DLQI (0–30)
                  {dlqiInterp && <span className={`emr-metric-pill emr-metric-pill--${dlqiInterp.tone}`}>{dlqiInterp.text}</span>}
                </span>
                <input id={`${uid}-dlqi`} type="number" min={0} max={30} value={draft.proms.dlqi_diem || ''} onChange={(e) => setProms('dlqi_diem', e.target.value)} />
              </label>

              <label htmlFor={`${uid}-cuq`} className="emr-field">
                <span className="emr-field__label">
                  CU-Q2oL
                  {cuqInterp && <span className="emr-metric-pill emr-metric-pill--info">{cuqInterp.text}</span>}
                </span>
                <input id={`${uid}-cuq`} type="text" inputMode="decimal" value={draft.proms.cu_q2ol_diem || ''} onChange={(e) => setProms('cu_q2ol_diem', e.target.value)} />
              </label>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('3') && (
        <EmrCard
          number="3"
          title="Bệnh sử các đợt bệnh trước đây"
          filledCount={stepStats['3']?.filled}
          totalCount={stepStats['3']?.total}
        >
          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
            <div className="emr-grid-3">
              <div className="emr-field">
                <span className="emr-field__label">Từng có đợt bệnh tương tự</span>
                <ChipRadioGroup
                  ariaLabel="Từng có đợt tương tự"
                  disabled={!canEditRecord}
                  value={draft.history.previous_episodes.tung_co_dot_tuong_tu}
                  onChange={(val) => setPrevEp('tung_co_dot_tuong_tu', val)}
                  options={[{ value: true, label: 'Có' }, { value: false, label: 'Lần đầu' }]}
                />
              </div>
              <label htmlFor={`${uid}-tuoi-kp`} className="emr-field">
                <span className="emr-field__label">Tuổi khởi phát lần đầu</span>
                <input id={`${uid}-tuoi-kp`} type="number" min={0} value={draft.history.previous_episodes.tuoi_khoi_phat || ''} onChange={(e) => setPrevEp('tuoi_khoi_phat', e.target.value)} />
              </label>
              <div className="emr-field">
                <span className="emr-field__label">Đã từng nhập viện vì mề đay / phù mạch</span>
                <ChipRadioGroup
                  ariaLabel="Đã từng nhập viện"
                  disabled={!canEditRecord}
                  value={draft.history.previous_episodes.da_tung_nhap_vien}
                  onChange={(val) => setPrevEp('da_tung_nhap_vien', val)}
                  options={[{ value: true, label: 'Có' }, { value: false, label: 'Không' }]}
                />
              </div>
              {draft.history.previous_episodes.da_tung_nhap_vien === true && (
                <label htmlFor={`${uid}-so-nv`} className="emr-field">
                  <span className="emr-field__label">Số lần nhập viện</span>
                  <input id={`${uid}-so-nv`} type="number" min={0} value={draft.history.previous_episodes.so_lan_nhap_vien || ''} onChange={(e) => setPrevEp('so_lan_nhap_vien', e.target.value)} />
                </label>
              )}
              <label htmlFor={`${uid}-dien-bien-truoc`} className="emr-field emr-field--span-2">
                <span className="emr-field__label">Diễn biến &amp; đáp ứng điều trị các đợt trước</span>
                <textarea id={`${uid}-dien-bien-truoc`} rows={2} value={draft.history.previous_episodes.dien_bien_cac_dot_truoc || ''} onChange={(e) => setPrevEp('dien_bien_cac_dot_truoc', e.target.value)} />
              </label>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('4') && (
        <EmrCard
          number="4"
          title="Tiền sử bản thân & Gia đình"
          filledCount={stepStats['4']?.filled}
          totalCount={stepStats['4']?.total}
        >
          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
            <div style={{ display: 'grid', gap: '0.65rem', marginBottom: '0.9rem' }}>
              {PERSONAL_HISTORY_ITEMS.map(([flagKey, detailKey, label]) => {
                const flagVal = draft.history.personal_history[flagKey]
                return (
                  <div key={flagKey} className="emr-grid-2" style={{ alignItems: 'center', padding: '0.45rem 0.65rem', borderRadius: '8px', background: 'var(--dm-surface-subtle)' }}>
                    <div className="emr-field">
                      <span className="emr-field__label">
                        <span>{label}</span>
                        <ProvenanceTag path={`history.personal_history.${flagKey}`} provenance={provenance} onRevert={handleRevert} disabled={!canEditRecord} />
                      </span>
                      <ChipRadioGroup
                        ariaLabel={label}
                        disabled={!canEditRecord}
                        value={flagVal}
                        onChange={(val) => setPersonal(flagKey, val)}
                        options={[{ value: true, label: 'Có' }, { value: false, label: 'Không' }]}
                      />
                    </div>
                    {flagVal === true && (
                      <label htmlFor={`${uid}-${detailKey}`} className="emr-field">
                        <span className="emr-field__label">
                          Chi tiết ghi rõ
                          <ProvenanceTag path={`history.personal_history.${detailKey}`} provenance={provenance} onRevert={handleRevert} disabled={!canEditRecord} />
                        </span>
                        <input
                          id={`${uid}-${detailKey}`}
                          value={draft.history.personal_history[detailKey] || ''}
                          onChange={(e) => setPersonal(detailKey, e.target.value)}
                          placeholder="Ghi rõ chẩn đoán / thuốc / dị nguyên…"
                        />
                      </label>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="emr-grid-2">
              <div className="emr-field">
                <span className="emr-field__label">
                  Tiền sử gia đình mắc mề đay / phù mạch / cơ địa
                  <ProvenanceTag path="record.common.tien_su_gia_dinh" provenance={provenance} onRevert={handleRevert} disabled={!canEditRecord} />
                </span>
                <ChipRadioGroup
                  ariaLabel="Tiền sử gia đình"
                  disabled={!canEditRecord}
                  value={draft.record.common.tien_su_gia_dinh}
                  onChange={(val) => setRecCommon('tien_su_gia_dinh', val)}
                  options={[
                    { value: 'Co', label: 'Có' },
                    { value: 'Khong', label: 'Không' },
                    { value: 'Khong ro', label: 'Không rõ' },
                  ]}
                />
              </div>
              {draft.record.common.tien_su_gia_dinh === 'Co' && (
                <label htmlFor={`${uid}-tsgd`} className="emr-field">
                  <span className="emr-field__label">Chi tiết tiền sử gia đình</span>
                  <input id={`${uid}-tsgd`} value={draft.record.common.tien_su_gia_dinh_ghi_ro || ''} onChange={(e) => setRecCommon('tien_su_gia_dinh_ghi_ro', e.target.value)} />
                </label>
              )}
            </div>
          </fieldset>
        </EmrCard>
      )}

      {(visible('5') || visible('6')) && (
        <EmrCard
          number="5·6"
          title="Khám toàn thân & Dấu hiệu sinh tồn"
          filledCount={(stepStats['5']?.filled || 0) + (stepStats['6']?.filled || 0)}
          totalCount={(stepStats['5']?.total || 0) + (stepStats['6']?.total || 0)}
        >
          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-4" style={{ marginBottom: '0.85rem' }}>
              <label htmlFor={`${uid}-mach`} className="emr-field">
                <span className="emr-field__label">Mạch (lần/phút)</span>
                <input id={`${uid}-mach`} inputMode="decimal" value={draft.vitals.mach || ''} onChange={(e) => setVitals('mach', e.target.value)} placeholder="70–90" />
              </label>
              <div className="emr-field">
                <span className="emr-field__label">Huyết áp Tâm thu / Tâm trương (mmHg)</span>
                <div className="emr-unit-wrap">
                  <input aria-label="Huyết áp tâm thu" inputMode="decimal" value={draft.vitals.huyet_ap_tam_thu || ''} onChange={(e) => setVitals('huyet_ap_tam_thu', e.target.value)} placeholder="120" />
                  <span>/</span>
                  <input aria-label="Huyết áp tâm trương" inputMode="decimal" value={draft.vitals.huyet_ap_tam_truong || ''} onChange={(e) => setVitals('huyet_ap_tam_truong', e.target.value)} placeholder="75" />
                </div>
              </div>
              <label htmlFor={`${uid}-temp`} className="emr-field">
                <span className="emr-field__label">Nhiệt độ (°C)</span>
                <input id={`${uid}-temp`} inputMode="decimal" value={draft.vitals.nhiet_do || ''} onChange={(e) => setVitals('nhiet_do', e.target.value)} placeholder="36.8" />
              </label>
              <label htmlFor={`${uid}-spo2`} className="emr-field">
                <span className="emr-field__label">SpO2 (%)</span>
                <input id={`${uid}-spo2`} inputMode="decimal" value={draft.vitals.spo2 || ''} onChange={(e) => setVitals('spo2', e.target.value)} placeholder="98" />
              </label>
            </div>

            <div className="emr-grid-2">
              <div className="emr-field">
                <span className="emr-field__label">Sốt trong đợt khám</span>
                <ChipRadioGroup
                  ariaLabel="Sốt"
                  disabled={!canEditVisit}
                  value={draft.visit.common.sot}
                  onChange={(val) => setVisCommon('sot', val)}
                  options={[{ value: true, label: 'Có sốt' }, { value: false, label: 'Không sốt' }]}
                />
                {draft.visit.common.sot === true && (
                  <input
                    aria-label="Nhiệt độ khi sốt (°C)"
                    inputMode="decimal"
                    value={draft.visit.common.sot_nhiet_do_c || ''}
                    onChange={(e) => setVisCommon('sot_nhiet_do_c', e.target.value)}
                    placeholder="Nhiệt độ sốt cao nhất (°C), VD: 38.5"
                    style={{ marginTop: '0.35rem' }}
                  />
                )}
              </div>

              <div className="emr-field">
                <span className="emr-field__label">Khám các cơ quan khác</span>
                <ChipRadioGroup
                  ariaLabel="Bất thường cơ quan khác"
                  disabled={!canEditVisit}
                  value={draft.vitals.bat_thuong_co_quan_khac}
                  onChange={(val) => setVitals('bat_thuong_co_quan_khac', val)}
                  options={[{ value: false, label: 'Chưa phát hiện bất thường' }, { value: true, label: 'Có bất thường' }]}
                />
                {draft.vitals.bat_thuong_co_quan_khac === true && (
                  <input
                    aria-label="Chi tiết bất thường cơ quan khác"
                    value={draft.vitals.bat_thuong_co_quan_khac_ghi_ro || ''}
                    onChange={(e) => setVitals('bat_thuong_co_quan_khac_ghi_ro', e.target.value)}
                    placeholder="Ghi rõ cơ quan bất thường (tuyến giáp, phổi, khớp…)"
                    style={{ marginTop: '0.35rem' }}
                  />
                )}
              </div>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('7') && (
        <EmrCard
          number="7"
          title="Kết quả Cận lâm sàng Mày đay mạn tính"
          filledCount={stepStats['7']?.filled}
          totalCount={stepStats['7']?.total}
        >
          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            {hasPendingLabOrders && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0.75rem',
                  marginBottom: '0.8rem',
                  borderRadius: '8px',
                  border: '1px solid var(--dm-border)',
                  background: 'var(--dm-surface-subtle)',
                  fontSize: '0.83rem',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(draft.labResult.autoFulfillOrders)}
                  onChange={(e) => onChange((prev) => ({
                    ...prev,
                    labResult: { ...prev.labResult, autoFulfillOrders: e.target.checked },
                  }))}
                />
                <span>
                  ✓ Tự động hoàn tất các mục chỉ định CLS đã nhập đủ kết quả (bỏ qua mục <em>Chưa làm</em>, tự nhận diện ASST âm tính)
                </span>
              </label>
            )}

            <div className="emr-grid-2" style={{ marginBottom: '0.85rem' }}>
              <div className="emr-field">
                <span className="emr-field__label">
                  <span>Test huyết thanh tự thân (ASST)</span>
                  {(labOrderBadges.test_huyet_thanh_tu_than || labOrderBadges.asst_duong_kinh_mm) && (
                    <span
                      className={`emr-metric-pill ${
                        (labOrderBadges.test_huyet_thanh_tu_than?.urgent || labOrderBadges.asst_duong_kinh_mm?.urgent)
                          ? 'emr-metric-pill--danger'
                          : 'emr-metric-pill--warn'
                      }`}
                    >
                      {(labOrderBadges.test_huyet_thanh_tu_than || labOrderBadges.asst_duong_kinh_mm).label}
                    </span>
                  )}
                </span>
                <ChipRadioGroup
                  ariaLabel="Test huyết thanh tự thân ASST"
                  disabled={!canEditVisit}
                  dangerValues={['Duong tinh']}
                  value={draft.labResult.detail.test_huyet_thanh_tu_than}
                  onChange={(val) => setLabDetail('test_huyet_thanh_tu_than', val)}
                  options={[
                    { value: 'Duong tinh', label: 'Dương tính' },
                    { value: 'Am tinh', label: 'Âm tính' },
                    { value: 'Chua lam', label: 'Chưa làm' },
                  ]}
                />
                {draft.labResult.detail.test_huyet_thanh_tu_than === 'Duong tinh' && (
                  <input
                    aria-label="Đường kính sẩn test ASST (mm)"
                    inputMode="decimal"
                    value={draft.labResult.detail.asst_duong_kinh_mm || ''}
                    onChange={(e) => setLabDetail('asst_duong_kinh_mm', e.target.value)}
                    placeholder="Đường kính chênh lệch sẩn phù ASST (mm)"
                    style={{ marginTop: '0.35rem' }}
                  />
                )}
              </div>

              <div className="emr-field">
                <span className="emr-field__label">
                  <span>Test hoạt hóa bạch cầu ái kiềm (BAT)</span>
                  {labOrderBadges.bat_ket_qua && (
                    <span className={`emr-metric-pill ${labOrderBadges.bat_ket_qua.urgent ? 'emr-metric-pill--danger' : 'emr-metric-pill--warn'}`}>
                      {labOrderBadges.bat_ket_qua.label}
                    </span>
                  )}
                </span>
                <ChipRadioGroup
                  ariaLabel="Test BAT"
                  disabled={!canEditVisit}
                  dangerValues={['Duong tinh']}
                  value={draft.labResult.detail.bat_ket_qua}
                  onChange={(val) => setLabDetail('bat_ket_qua', val)}
                  options={[
                    { value: 'Duong tinh', label: 'Dương tính' },
                    { value: 'Am tinh', label: 'Âm tính' },
                    { value: 'Chua lam', label: 'Chưa làm' },
                  ]}
                />
              </div>
            </div>

            <div className="emr-grid-4">
              <LabNumberField field="wbc" label="WBC" orderBadge={labOrderBadges.wbc} value={draft.labResult.result.wbc} onChange={(v) => setLabCommon('wbc', v)} disabled={!canEditVisit} />
              <LabNumberField field="eo" label="Bạch cầu ưa acid (EO)" orderBadge={labOrderBadges.eo} value={draft.labResult.detail.eo} onChange={(v) => setLabDetail('eo', v)} disabled={!canEditVisit} />
              <LabNumberField field="ba_bach_cau" label="Bạch cầu ưa bazơ (BA)" orderBadge={labOrderBadges.ba_bach_cau} value={draft.labResult.detail.ba_bach_cau} onChange={(v) => setLabDetail('ba_bach_cau', v)} disabled={!canEditVisit} />
              <LabNumberField field="crp" label="CRP" orderBadge={labOrderBadges.crp} value={draft.labResult.result.crp} onChange={(v) => setLabCommon('crp', v)} disabled={!canEditVisit} />

              <LabNumberField field="ige_toan_phan" label="IgE toàn phần" orderBadge={labOrderBadges.ige_toan_phan} value={draft.labResult.result.ige_toan_phan} onChange={(v) => setLabCommon('ige_toan_phan', v)} disabled={!canEditVisit} />
              <LabNumberField field="anti_tpo" label="IgG Anti-TPO" orderBadge={labOrderBadges.anti_tpo} value={draft.labResult.detail.anti_tpo} onChange={(v) => setLabDetail('anti_tpo', v)} disabled={!canEditVisit} />
              <LabNumberField field="tsh" label="TSH" orderBadge={labOrderBadges.tsh} value={draft.labResult.detail.tsh} onChange={(v) => setLabDetail('tsh', v)} disabled={!canEditVisit} />
              <LabNumberField field="ft4" label="FT4" orderBadge={labOrderBadges.ft4} value={draft.labResult.detail.ft4} onChange={(v) => setLabDetail('ft4', v)} disabled={!canEditVisit} />

              <LabNumberField field="ft3" label="FT3" orderBadge={labOrderBadges.ft3} value={draft.labResult.detail.ft3} onChange={(v) => setLabDetail('ft3', v)} disabled={!canEditVisit} />
              <LabNumberField field="mau_lang_1h" label="Máu lắng 1h" orderBadge={labOrderBadges.mau_lang_1h} value={draft.labResult.detail.mau_lang_1h} onChange={(v) => setLabDetail('mau_lang_1h', v)} disabled={!canEditVisit} />
              <LabNumberField field="mau_lang_2h" label="Máu lắng 2h" orderBadge={labOrderBadges.mau_lang_2h} value={draft.labResult.detail.mau_lang_2h} onChange={(v) => setLabDetail('mau_lang_2h', v)} disabled={!canEditVisit} />

              <div className="emr-field">
                <span className="emr-field__label">
                  <span>ANA (HEp-2)</span>
                  {labOrderBadges.ana_hep2 && (
                    <span className={`emr-metric-pill ${labOrderBadges.ana_hep2.urgent ? 'emr-metric-pill--danger' : 'emr-metric-pill--warn'}`}>
                      {labOrderBadges.ana_hep2.label}
                    </span>
                  )}
                </span>
                <ChipRadioGroup
                  ariaLabel="ANA HEp-2"
                  disabled={!canEditVisit}
                  dangerValues={['Duong tinh']}
                  value={draft.labResult.detail.ana_hep2}
                  onChange={(val) => setLabDetail('ana_hep2', val)}
                  options={[{ value: 'Duong tinh', label: 'Dương tính' }, { value: 'Am tinh', label: 'Âm tính' }]}
                />
              </div>
            </div>
          </fieldset>
        </EmrCard>
      )}

      {visible('8') && (
        <EmrCard
          number="8"
          title="Nghiệm pháp kích thích (CIndU Provocation Tests)"
          filledCount={stepStats['8']?.filled}
          totalCount={stepStats['8']?.total}
          headerRight={canEditVisit ? (
            <button
              type="button"
              className="secondary"
              onClick={() => onChange((prev) => ({
                ...prev,
                provocation: {
                  ...prev.provocation,
                  items: [
                    ...(prev.provocation.items || []),
                    {
                      loai_nghiem_phap: String(provTypes[0]?.ma_nghiem_phap || '2'),
                      ket_qua: 'Am tinh',
                      nguong_gia_tri_so: '',
                      nguong_gia_tri_chu: '',
                      don_vi_do: '',
                      diem_ngua_nrs: '',
                      diem_bong_rat_nrs: '',
                      diem_dau_nrs: '',
                      can_nguyen_khac_ten: '',
                    },
                  ],
                },
              }))}
            >
              + Thêm dòng nghiệm pháp
            </button>
          ) : null}
        >

          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-2" style={{ marginBottom: '0.85rem' }}>
              <div className="emr-field">
                <span className="emr-field__label">Đã ngừng kháng Histamine H1 trước test</span>
                <ChipRadioGroup
                  ariaLabel="Ngừng kháng histamine"
                  disabled={!canEditVisit}
                  value={draft.provocation.ngung_khang_histamine}
                  onChange={(val) => onChange((prev) => ({
                    ...prev,
                    provocation: { ...prev.provocation, ngung_khang_histamine: val },
                  }))}
                  options={[{ value: true, label: 'Đã ngừng' }, { value: false, label: 'Chưa ngừng' }]}
                />
                {draft.provocation.ngung_khang_histamine === true && (
                  <input
                    aria-label="Số ngày đã ngừng kháng histamine"
                    inputMode="decimal"
                    value={draft.provocation.thoi_gian_ngung_histamine || ''}
                    onChange={(e) => onChange((prev) => ({
                      ...prev,
                      provocation: { ...prev.provocation, thoi_gian_ngung_histamine: e.target.value },
                    }))}
                    placeholder="Số ngày ngừng (chuẩn ≥ 3–7 ngày)"
                    style={{ marginTop: '0.35rem' }}
                  />
                )}
              </div>

              <div className="emr-field">
                <span className="emr-field__label">Đã ngừng Corticoid hệ thống trước test</span>
                <ChipRadioGroup
                  ariaLabel="Ngừng corticoid"
                  disabled={!canEditVisit}
                  value={draft.provocation.ngung_corticoid}
                  onChange={(val) => onChange((prev) => ({
                    ...prev,
                    provocation: { ...prev.provocation, ngung_corticoid: val },
                  }))}
                  options={[{ value: true, label: 'Đã ngừng' }, { value: false, label: 'Chưa ngừng' }]}
                />
                {draft.provocation.ngung_corticoid === true && (
                  <input
                    aria-label="Số ngày đã ngừng corticoid"
                    inputMode="decimal"
                    value={draft.provocation.thoi_gian_ngung_corticoid || ''}
                    onChange={(e) => onChange((prev) => ({
                      ...prev,
                      provocation: { ...prev.provocation, thoi_gian_ngung_corticoid: e.target.value },
                    }))}
                    placeholder="Số ngày ngừng (chuẩn ≥ 7 ngày)"
                    style={{ marginTop: '0.35rem' }}
                  />
                )}
              </div>
            </div>

            {(draft.provocation.ngung_khang_histamine !== null || draft.provocation.ngung_corticoid !== null)
              && (!draft.provocation.items || draft.provocation.items.length === 0) && (
              <p role="status" className="emr-alert emr-alert--warn" style={{ marginBottom: '0.65rem' }}>
                Vui lòng thêm ít nhất 1 dòng nghiệm pháp bên dưới để lưu thông tin ngừng kháng Histamine / Corticoid.
              </p>
            )}

            {(draft.provocation.items || []).map((item, idx) => {
              const selectedType = provTypes.find((pt) => String(pt.ma_nghiem_phap) === String(item.loai_nghiem_phap)) || null
              const timerSpec = getStandardProvocationMinutes(selectedType)
              const hasThresholdValue = Boolean(String(item.nguong_gia_tri_so || '').trim() || String(item.nguong_gia_tri_chu || '').trim())
              return (
              <div key={idx} style={{ padding: '0.65rem', marginBottom: '0.6rem', border: '1px solid var(--dm-border)', borderRadius: '8px' }}>
                <div className="emr-grid-4" style={{ alignItems: 'end' }}>
                  <label className="emr-field">
                    <span className="emr-field__label">Loại nghiệm pháp</span>
                    {provTypes.length > 0 ? (
                      <select
                        value={item.loai_nghiem_phap}
                        onChange={(e) => onChange((prev) => {
                          const nextItems = [...prev.provocation.items]
                          const nextType = provTypes.find((pt) => String(pt.ma_nghiem_phap) === String(e.target.value))
                          nextItems[idx] = {
                            ...nextItems[idx],
                            loai_nghiem_phap: e.target.value,
                            can_nguyen_khac_ten: nextType?.la_can_nguyen_khac ? nextItems[idx].can_nguyen_khac_ten : '',
                          }
                          return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                        })}
                      >
                        {provTypes.map((pt) => (
                          <option key={pt.ma_nghiem_phap} value={String(pt.ma_nghiem_phap)}>
                            {pt.ten_nghiem_phap}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={item.loai_nghiem_phap}
                        onChange={(e) => onChange((prev) => {
                          const nextItems = [...prev.provocation.items]
                          const nextType = provTypes.find((pt) => String(pt.ma_nghiem_phap) === String(e.target.value))
                          nextItems[idx] = {
                            ...nextItems[idx],
                            loai_nghiem_phap: e.target.value,
                            can_nguyen_khac_ten: nextType?.la_can_nguyen_khac ? nextItems[idx].can_nguyen_khac_ten : '',
                          }
                          return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                        })}
                        placeholder="Mã loại nghiệm pháp"
                      />
                    )}
                  </label>

                  <label className="emr-field">
                    <span className="emr-field__label">Kết quả</span>
                    <select
                      value={item.ket_qua}
                      onChange={(e) => onChange((prev) => {
                        const nextItems = [...prev.provocation.items]
                        nextItems[idx] = { ...nextItems[idx], ket_qua: e.target.value }
                        return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                      })}
                    >
                      <option value="Duong tinh">Dương tính</option>
                      <option value="Am tinh">Âm tính</option>
                    </select>
                  </label>

                  <label className="emr-field">
                    <span className="emr-field__label">Ngưỡng số &amp; Đơn vị{hasThresholdValue ? ' *' : ''}</span>
                    <div className="emr-unit-wrap">
                      <input
                        value={item.nguong_gia_tri_so}
                        onChange={(e) => onChange((prev) => {
                          const nextItems = [...prev.provocation.items]
                          nextItems[idx] = { ...nextItems[idx], nguong_gia_tri_so: e.target.value }
                          return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                        })}
                        placeholder="Ngưỡng"
                      />
                      <input
                        value={item.don_vi_do}
                        onChange={(e) => onChange((prev) => {
                          const nextItems = [...prev.provocation.items]
                          nextItems[idx] = { ...nextItems[idx], don_vi_do: e.target.value }
                          return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                        })}
                        placeholder="phut/diem/°C"
                      />
                    </div>
                  </label>

                  <button
                    type="button"
                    className="secondary"
                    onClick={() => onChange((prev) => ({
                      ...prev,
                      provocation: {
                        ...prev.provocation,
                        items: prev.provocation.items.filter((_, i) => i !== idx),
                      },
                    }))}
                  >
                    Xóa dòng
                  </button>
                </div>

                <div className="emr-grid-4" style={{ marginTop: '0.5rem' }}>
                  <label className="emr-field">
                    <span className="emr-field__label">Ngưỡng mô tả (chữ)</span>
                    <input
                      value={item.nguong_gia_tri_chu || ''}
                      onChange={(e) => onChange((prev) => {
                        const nextItems = [...prev.provocation.items]
                        nextItems[idx] = { ...nextItems[idx], nguong_gia_tri_chu: e.target.value }
                        return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                      })}
                      placeholder="VD: Độ 2 / 4°C…"
                      maxLength={100}
                    />
                  </label>
                  <label className="emr-field">
                    <span className="emr-field__label">Ngứa NRS (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={1}
                      value={item.diem_ngua_nrs || ''}
                      onChange={(e) => onChange((prev) => {
                        const nextItems = [...prev.provocation.items]
                        nextItems[idx] = { ...nextItems[idx], diem_ngua_nrs: e.target.value }
                        return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                      })}
                    />
                  </label>
                  <label className="emr-field">
                    <span className="emr-field__label">Bỏng rát NRS (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={1}
                      value={item.diem_bong_rat_nrs || ''}
                      onChange={(e) => onChange((prev) => {
                        const nextItems = [...prev.provocation.items]
                        nextItems[idx] = { ...nextItems[idx], diem_bong_rat_nrs: e.target.value }
                        return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                      })}
                    />
                  </label>
                  <label className="emr-field">
                    <span className="emr-field__label">Đau NRS (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={1}
                      value={item.diem_dau_nrs || ''}
                      onChange={(e) => onChange((prev) => {
                        const nextItems = [...prev.provocation.items]
                        nextItems[idx] = { ...nextItems[idx], diem_dau_nrs: e.target.value }
                        return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                      })}
                    />
                  </label>
                </div>

                {selectedType?.la_can_nguyen_khac && (
                  <label className="emr-field" style={{ marginTop: '0.55rem' }}>
                    <span className="emr-field__label">Tên căn nguyên khác (bắt buộc)</span>
                    <input
                      required
                      value={item.can_nguyen_khac_ten || ''}
                      onChange={(e) => onChange((prev) => {
                        const nextItems = [...prev.provocation.items]
                        nextItems[idx] = { ...nextItems[idx], can_nguyen_khac_ten: e.target.value }
                        return { ...prev, provocation: { ...prev.provocation, items: nextItems } }
                      })}
                      placeholder="Nhập cụ thể căn nguyên kích thích khác…"
                    />
                  </label>
                )}

                {(selectedType?.phuong_phap_thuc_hien || timerSpec.minutes || selectedType?.la_can_nguyen_khac) && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.6rem',
                      marginTop: '0.55rem',
                      padding: '0.45rem 0.65rem',
                      borderRadius: '6px',
                      background: 'var(--dm-surface-subtle)',
                      fontSize: '0.8rem',
                    }}
                  >
                    {selectedType.phuong_phap_thuc_hien && (
                      <span>
                        <strong>Quy trình chuẩn:</strong> {selectedType.phuong_phap_thuc_hien}
                      </span>
                    )}
                    {(timerSpec.minutes || selectedType?.la_can_nguyen_khac) && (
                      <ProvocationTimerButton
                        key={`${idx}-${item.loai_nghiem_phap}-${timerSpec.minutes || 'custom'}`}
                        standardMinutes={timerSpec.minutes}
                        isReference={timerSpec.source === 'eaaci_reference'}
                        allowCustom={Boolean(selectedType?.la_can_nguyen_khac)}
                        testName={selectedType.ten_nghiem_phap}
                      />
                    )}
                  </div>
                )}
              </div>
              )
            })}
          </fieldset>
        </EmrCard>
      )}

      {visible('9') && (
        <EmrCard
          number="9"
          title="Chẩn đoán xác định, Tóm tắt & Kế hoạch tái khám"
          filledCount={stepStats['9']?.filled}
          totalCount={stepStats['9']?.total}
          headerRight={canEditVisit ? (
            <button
              type="button"
              className="secondary"
              onClick={() => setVisCommon('tom_tat_buoi_kham', generateClinicalSummary(draft, 'MAN'))}
            >
              ✦ Tạo nháp tóm tắt lâm sàng
            </button>
          ) : null}
        >

          <fieldset disabled={!canEditRecord} className="emr-fieldset-plain" style={{ marginBottom: '0.9rem' }}>
            {positiveProvItems.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                  marginBottom: '0.85rem',
                  padding: '0.6rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid var(--dm-border)',
                  background: 'var(--dm-surface-subtle)',
                  fontSize: '0.82rem',
                }}
              >
                <div>
                  <strong>Nghiệm pháp kích thích dương tính (Bước 8):</strong>{' '}
                  {positiveProvItems
                    .map(({ item, testName }) => (item.nguong_gia_tri_so
                      ? `${testName} (${item.nguong_gia_tri_so}${item.don_vi_do ? ` ${item.don_vi_do}` : ''})`
                      : testName))
                    .join('; ')}
                </div>
                <button
                  type="button"
                  className="secondary"
                  disabled={!canEditRecord}
                  onClick={applyPositiveProvocationsToCindu}
                >
                  ✓ Áp dụng vào phân nhóm CIndU
                </button>
              </div>
            )}

            <div className="emr-grid-2" style={{ marginBottom: '0.85rem' }}>
              <div className="emr-field">
                <span className="emr-field__label">Chẩn đoán thể bệnh chính *</span>
                <ChipRadioGroup
                  ariaLabel="Chẩn đoán chính"
                  disabled={!canEditRecord}
                  allowClear={false}
                  value={draft.record.detail.chan_doan_chinh}
                  onChange={handleSelectMainDiagnosis}
                  options={[
                    { value: 'CSU', label: 'CSU (Tự phát)' },
                    { value: 'CIndU', label: 'CIndU (Cảm ứng)' },
                    { value: 'CSU + CIndU', label: 'CSU + CIndU' },
                    { value: 'Phu mach don thuan', label: 'Phù mạch đơn thuần' },
                  ]}
                />
              </div>

              {['CSU', 'CSU + CIndU'].includes(draft.record.detail.chan_doan_chinh) && (
                <div className="emr-field">
                  <span className="emr-field__label">Phân nhóm cơ chế nội sinh CSU (Endotype)</span>
                  <ChipRadioGroup
                    ariaLabel="Phân nhóm CSU"
                    disabled={!canEditRecord}
                    value={draft.record.detail.phan_nhom_csu}
                    onChange={(val) => setRecDetail('phan_nhom_csu', val)}
                    options={[
                      { value: 'CSU Type I', label: 'Type I (Autoallergic IgE)' },
                      { value: 'CSU Type IIb', label: 'Type IIb (Autoimmune IgG)' },
                      { value: 'Chong lap Type I + Type IIb', label: 'Chồng lấp I + IIb' },
                      { value: 'Khong xac dinh', label: 'Chưa xác định' },
                    ]}
                  />
                  <div
                    style={{
                      marginTop: '0.45rem',
                      padding: '0.45rem 0.65rem',
                      borderRadius: '6px',
                      border: '1px solid var(--dm-border)',
                      background: 'var(--dm-surface-subtle)',
                      fontSize: '0.77rem',
                      color: 'var(--dm-text-muted)',
                    }}
                  >
                    {labEndotypeHint.markers.length > 0 && (
                      <div style={{ marginBottom: '0.2rem', color: 'var(--dm-text)' }}>
                        <strong>CLS Bước 7:</strong> {labEndotypeHint.markers.join(' · ')}
                        {labEndotypeHint.suggestedCode ? ` → ${formatEnumDisplay('phan_nhom_csu', labEndotypeHint.suggestedCode)}` : ''}
                      </div>
                    )}
                    <div>{labEndotypeHint.hintText}</div>
                  </div>
                </div>
              )}
            </div>

            {['CIndU', 'CSU + CIndU'].includes(draft.record.detail.chan_doan_chinh) && (
              <div className="emr-field">
                <span className="emr-field__label">Phân nhóm mày đay mạn tính cảm ứng (CIndU)</span>
                <div className="emr-chip-group">
                  {CINDU_SUBTYPE_ITEMS.map(([flagKey, label]) => {
                    const active = draft.record.detail[flagKey] === true
                    const displayLabel = flagKey === 'may_day_cam_ung_khac'
                      ? `${label} (nóng, áp lực chậm, rung…)`
                      : label
                    return (
                      <button
                        key={flagKey}
                        type="button"
                        aria-pressed={active}
                        className={`emr-chip emr-chip--check ${active ? 'emr-chip--selected' : ''}`}
                        onClick={() => setRecDetail(flagKey, !active)}
                      >
                        <span className="emr-chip__indicator emr-chip__indicator--check" aria-hidden="true" />
                        <span>{displayLabel}</span>
                      </button>
                    )
                  })}
                </div>
                {draft.record.detail.may_day_cam_ung_khac === true && (
                  <input
                    aria-label="Chi tiết mày đay cảm ứng khác"
                    value={draft.record.detail.may_day_cam_ung_khac_ghi_ro || ''}
                    onChange={(e) => setRecDetail('may_day_cam_ung_khac_ghi_ro', e.target.value)}
                    placeholder="Ghi rõ: Mày đay do nóng, áp lực chậm, rung, tiếp xúc…"
                    style={{ marginTop: '0.4rem' }}
                  />
                )}
              </div>
            )}
          </fieldset>

          {activeStops.length > 0 && (
            <div className="emr-alert emr-alert--warn" role="status">
              <strong>Lưu ý ngừng thuốc trước tái khám (sẽ tự động đính kèm vào thông báo lịch hẹn gửi bệnh nhân):</strong>{' '}
              {activeStops.map((s) => `${s.thuoc_can_ngung}${s.thoi_gian_ngung_ngay != null ? ` (${s.thoi_gian_ngung_ngay} ngày)` : ''}`).join('; ')}
            </div>
          )}

          <fieldset disabled={!canEditVisit} className="emr-fieldset-plain">
            <div className="emr-grid-2">
              <label htmlFor={`${uid}-cd-tai-kham`} className="emr-field emr-field--span-2">
                <span className="emr-field__label">
                  {Number(draft.visit?.lan_kham_thu || 1) > 1
                    ? `Chẩn đoán & đánh giá đáp ứng tái khám (Lần ${draft.visit.lan_kham_thu})`
                    : 'Chẩn đoán lâm sàng phiên khám này'}
                </span>
                <input
                  id={`${uid}-cd-tai-kham`}
                  value={draft.visit.detail.chan_doan_tai_kham || ''}
                  onChange={(e) => setVisDetail('chan_doan_tai_kham', e.target.value)}
                  placeholder="VD: CSU Type IIb chưa kiểm soát với sgAH1 liều chuẩn — cân nhắc nâng bậc x2/x4…"
                />
              </label>

              <label htmlFor={`${uid}-tom-tat`} className="emr-field emr-field--span-2">
                <span className="emr-field__label">Tóm tắt buổi khám lâm sàng</span>
                <textarea
                  id={`${uid}-tom-tat`}
                  rows={3}
                  value={draft.visit.common.tom_tat_buoi_kham || ''}
                  onChange={(e) => setVisCommon('tom_tat_buoi_kham', e.target.value)}
                />
              </label>

              <label htmlFor={`${uid}-huong-xt`} className="emr-field">
                <span className="emr-field__label">Hướng xử trí lần khám tiếp theo (bậc phác đồ EAACI)</span>
                <textarea
                  id={`${uid}-huong-xt`}
                  rows={2}
                  value={draft.visit.common.huong_xu_tri_lan_sau || ''}
                  onChange={(e) => setVisCommon('huong_xu_tri_lan_sau', e.target.value)}
                  placeholder="VD: Đánh giá UCT sau 4 tuần; nếu UCT < 12 cân nhắc tăng liều sgAH1 x4 hoặc phối hợp Omalizumab…"
                />
              </label>

              <label htmlFor={`${uid}-dan-do`} className="emr-field">
                <span className="emr-field__label">Lời dặn bệnh nhân</span>
                <textarea
                  id={`${uid}-dan-do`}
                  rows={2}
                  value={draft.visit.common.dan_do || ''}
                  onChange={(e) => setVisCommon('dan_do', e.target.value)}
                  placeholder="VD: Tránh NSAIDs, ghi nhật ký UAS7 đủ 7 ngày trước tái khám…"
                />
              </label>

              <div className="emr-field emr-field--span-2">
                <span className="emr-field__label">Ngày hẹn tái khám</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                  <input
                    aria-label="Ngày hẹn tái khám"
                    type="date"
                    style={{ width: 'auto' }}
                    value={draft.visit.common.ngay_hen_tai_kham || ''}
                    onChange={(e) => setVisCommon('ngay_hen_tai_kham', e.target.value)}
                  />
                  {[14, 28, 56, 90].map((days) => {
                    const targetIso = addDaysIso(draft.visit.ngay_kham, days)
                    const isPicked = draft.visit.common.ngay_hen_tai_kham === targetIso
                    return (
                      <button
                        key={days}
                        type="button"
                        aria-pressed={isPicked}
                        className={`emr-chip ${isPicked ? 'emr-chip--selected' : ''}`}
                        onClick={() => setVisCommon('ngay_hen_tai_kham', isPicked ? '' : targetIso)}
                      >
                        +{days} ngày ({days / 7 >= 1 ? `${Math.round(days / 7)} tuần` : ''})
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </fieldset>

          {!showAll && !hideInlineStepNav && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.95rem' }}>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  const idx = activeStepKeys.indexOf(step)
                  if (idx > 0) selectStep(activeStepKeys[idx - 1])
                }}
              >
                ‹ Bước trước
              </button>
            </div>
          )}
        </EmrCard>
      )}

      {!showAll && !hideInlineStepNav && step !== '9' && (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.25rem' }}>
          <button
            type="button"
            className="secondary"
            disabled={activeStepKeys.indexOf(step) <= 0}
            onClick={() => {
              const idx = activeStepKeys.indexOf(step)
              if (idx > 0) selectStep(activeStepKeys[idx - 1])
            }}
          >
            ‹ Bước trước
          </button>
          <button
            type="button"
            className="secondary"
            disabled={activeStepKeys.indexOf(step) >= activeStepKeys.length - 1}
            onClick={() => {
              const idx = activeStepKeys.indexOf(step)
              if (idx < activeStepKeys.length - 1) selectStep(activeStepKeys[idx + 1])
            }}
          >
            Bước tiếp ›
          </button>
        </div>
      )}
      </div>
    </div>
  )
}
