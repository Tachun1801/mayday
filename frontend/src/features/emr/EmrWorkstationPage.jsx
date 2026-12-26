import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { useResource } from '../../shared/use-resource.js'
import { dispatchCountersRefresh } from '../../shared/use-workspace-counters.js'
import { ResourceState } from '../../shared/ui/DataView.jsx'
import { RecordStatusBadge, RecordTypeBadge } from '../../shared/ui/StatusBadge.jsx'
import { useToast } from '../../shared/ui/toast-context.js'
import { useSession } from '../auth/context.js'
import { canActAsTreatingDoctor, hasAllAllowedActions, hasAllowedAction, isAdminRole, isNurseRole, isOwnPatientRecord } from '../auth/session.js'
import { todayInVietnam } from '../patient-portal/portal.js'
import { MediaPanel } from '../media/MediaPanel.jsx'
import { RecordAnswersPanel } from '../forms/RecordAnswersPanel.jsx'
import { RecordCancelAction } from '../medical-records/RecordCancelAction.jsx'
import { RoomPicker } from '../../shared/ui/CatalogPickers.jsx'
import {
  buildAcceptQueueVisitPayload,
  buildWorkspacePatchPayload,
  commitDraftBaseline,
  computeEmrProgress,
  computeProvenanceDiff,
  countEmrFollowUpItems,
  getAdjacentEmrStep,
  hasEmrUnsavedChanges,
  hydrateEmrDraft,
  loadSessionDraft,
  mergeRestoredSessionDraft,
  removeSessionDraft,
  saveSessionDraft,
  validateBeforeComplete,
  validateProvocationDraft,
} from './emr-state.js'
import { EmrPatientBanner } from './EmrPatientBanner.jsx'
import { EmrAdminTab } from './EmrAdminTab.jsx'
import { EmrPrintSheet } from './EmrPrintSheet.jsx'
import { EmrManSteps } from './EmrManSteps.jsx'
import { EmrCapSteps } from './EmrCapSteps.jsx'
import { EmrCustomSteps } from './EmrCustomSteps.jsx'
import { EmrFollowUpTab } from './EmrFollowUpTab.jsx'
import { EmrClassificationCard } from './EmrClassificationCard.jsx'
import { EmrLesionProgressionPanel } from './EmrLesionProgressionPanel.jsx'

const WORKLIST_FILTERS = [
  ['all', 'Tất cả'],
  ['pending', 'Chờ nhận'],
  ['in_progress', 'Đang khám'],
  ['completed', 'Hoàn tất'],
]

export function EmrActionBar({
  recordWritable = false,
  recordStatus = '',
  activeTab = 'B',
  stepShowAll = false,
  recordType = 'MAN',
  activeStep = '1',
  draft = null,
  hasUnsavedChanges = false,
  saving = false,
  onStepChange = null,
  onSaveDraft = null,
  onStartExam = null,
  onOpenComplete = null,
}) {
  const showStepNav = activeTab === 'B' && !stepShowAll && (recordType === 'MAN' || recordType === 'CAP')
  const { prev, next } = showStepNav ? getAdjacentEmrStep(recordType, activeStep, draft) : { prev: null, next: null }

  return (
    <footer className="emr-actionbar emr-screen-only">
      <div className="emr-actionbar__left">
        {showStepNav && (
          <div className="emr-actionbar__group">
            <button
              type="button"
              className="secondary emr-actionbar__step-btn"
              disabled={!prev}
              onClick={() => prev && onStepChange?.(prev.key)}
            >
              ‹ Bước trước
            </button>
            <button
              type="button"
              className="secondary emr-actionbar__step-btn"
              disabled={!next}
              onClick={() => next && onStepChange?.(next.key)}
            >
              {next ? `Tiếp: ${next.label} ›` : 'Bước cuối'}
            </button>
          </div>
        )}
        <span className="emr-actionbar__hint">
          {recordWritable ? 'Ctrl+S lưu · ' : ''}Alt+←/→ bước
        </span>
      </div>

      <div className="emr-actionbar__group">
        {!recordWritable ? (
          <span className="emr-save-pill emr-save-pill--ro">Chế độ chỉ đọc</span>
        ) : hasUnsavedChanges ? (
          <span className="emr-save-pill emr-save-pill--dirty">Có thay đổi chưa lưu</span>
        ) : (
          <span className="emr-save-pill">Đã đồng bộ</span>
        )}

        {recordWritable && (
          <>
            <button type="button" className="secondary" disabled={saving} onClick={() => onSaveDraft?.()}>
              {saving ? 'Đang lưu…' : 'Lưu nháp'}
            </button>
            {recordStatus === 'draft' && (
              <button type="button" disabled={saving} onClick={() => onStartExam?.()}>
                Bắt đầu khám
              </button>
            )}
            {recordStatus === 'in_progress' && (
              <button type="button" disabled={saving} onClick={() => onOpenComplete?.()}>
                Hoàn tất bệnh án
              </button>
            )}
          </>
        )}
      </div>
    </footer>
  )
}

export function EmrWorklistItem({
  item,
  isSelected = false,
  canAcceptQueue = false,
  isOwnRecord = false,
  acceptingId = '',
  onOpenAcceptModal = null,
}) {
  const isPendingQueue = item.worklist_state === 'pending'
    || item.has_visit === false
    || item.bucket === 'pending_queue'
    || item.is_pending_queue === true
  const itemStatus = item.trang_thai ?? item.status
  const isAccepting = acceptingId === String(item.record_id)
  const allowAccept = canAcceptQueue && !isOwnRecord
  return (
    <li className={`emr-patient-item ${isSelected ? 'emr-patient-item--active' : ''}`}>
      <div className="emr-patient-item__head">
        {isPendingQueue ? (
          allowAccept ? (
            <button
              type="button"
              className="emr-patient-item__name emr-patient-item__link emr-patient-item__trigger"
              disabled={isAccepting}
              onClick={() => onOpenAcceptModal?.(item)}
            >
              {item.full_name}
            </button>
          ) : (
            <span className="emr-patient-item__name">{item.full_name}</span>
          )
        ) : (
          <Link
            className="emr-patient-item__name emr-patient-item__link"
            to={`/emr/${encodeURIComponent(item.record_id)}`}
            aria-current={isSelected ? 'page' : undefined}
          >
            {item.full_name}
          </Link>
        )}
        <span className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--dm-text-muted)' }}>
          #{item.record_id}
        </span>
      </div>
      <div className="emr-patient-item__meta tabular-nums">
        BN #{item.patient_id}
        {item.phone ? ` · ${item.phone}` : ''}
        {item.latest_visit_number ? ` · Lần ${item.latest_visit_number}` : ''}
      </div>
      <div className="emr-patient-item__tags">
        <RecordTypeBadge type={item.loai_benh_an} />
        <RecordStatusBadge status={itemStatus} />
        {item.latest_uas7 != null && (
          <span className="badge badge-neutral tabular-nums">UAS7 {item.latest_uas7}</span>
        )}
      </div>
      {isPendingQueue && allowAccept && (
        <div className="emr-patient-item__cta" aria-hidden="true">
          {isAccepting ? 'Đang nhận ca…' : 'Nhận ca & Mở Bàn khám'}
        </div>
      )}
      {isPendingQueue && isOwnRecord && (
        <div style={{ fontSize: '0.74rem', color: 'var(--dm-text-muted)' }}>
          Hồ sơ của chính bạn (không tự nhận ca)
        </div>
      )}
    </li>
  )
}

export function EmrWorkstationPage({ clinicalRenderer = null, followUpRenderer = null }) {
  const { id: activeRecordId } = useParams()
  const navigate = useNavigate()
  const { session, signOut } = useSession()
  const { notify } = useToast()

  const user = session?.user
  const sessionToken = session?.token || ''
  const sessionId = session?.id || null
  const accountId = user?.account_id ? String(user.account_id) : ''
  const staffId = user?.staff_id ? String(user.staff_id) : ''
  const blockedFromEmr = isAdminRole(user) || isNurseRole(user) || (Array.isArray(user?.allowed_actions) && !hasAllowedAction(user, 'records.read'))
  const canRecordsWrite = Boolean(!blockedFromEmr && canActAsTreatingDoctor(user))
  const canPatientsWrite = Boolean(!blockedFromEmr && staffId && hasAllowedAction(user, 'patients.write'))
  const canAcceptQueue = Boolean(!blockedFromEmr && canActAsTreatingDoctor(user) && hasAllAllowedActions(user, ['patients.write', 'records.write']))
  const canMediaWrite = Boolean(!blockedFromEmr && staffId && hasAllowedAction(user, 'media.write'))

  const [filter, setFilter] = useState('all')
  const [searchText, setSearchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [worklistRev, setWorklistRev] = useState(0)
  const [workspaceRev, setWorkspaceRev] = useState(0)
  const [reloadRequest, setReloadRequest] = useState(null)
  const [focusMode, setFocusMode] = useState(false)
  const [activeTab, setActiveTab] = useState('B')
  const [stepNavState, setStepNavState] = useState({ recordId: '', step: '1', showAll: false })
  const activeStep = stepNavState.recordId === String(activeRecordId || '') ? stepNavState.step : '1'
  const stepShowAll = stepNavState.recordId === String(activeRecordId || '') ? stepNavState.showAll : false

  const setActiveStep = useCallback((nextOrFn) => {
    const rid = String(activeRecordId || '')
    setStepNavState((prev) => {
      const curStep = prev.recordId === rid ? prev.step : '1'
      const curShowAll = prev.recordId === rid ? prev.showAll : false
      const nextStep = typeof nextOrFn === 'function' ? nextOrFn(curStep) : nextOrFn
      return { recordId: rid, step: nextStep, showAll: curShowAll }
    })
  }, [activeRecordId])

  const setStepShowAll = useCallback((nextOrFn) => {
    const rid = String(activeRecordId || '')
    setStepNavState((prev) => {
      const curStep = prev.recordId === rid ? prev.step : '1'
      const curShowAll = prev.recordId === rid ? prev.showAll : false
      const nextShowAll = typeof nextOrFn === 'function' ? nextOrFn(curShowAll) : nextOrFn
      return { recordId: rid, step: curStep, showAll: nextShowAll }
    })
  }, [activeRecordId])

  const [snapshotState, setSnapshotState] = useState({ recordId: '', error: '', data: null })
  const [draft, setDraft] = useState(null)
  const [restorableSessionDraft, setRestorableSessionDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [submittingCustomForm, setSubmittingCustomForm] = useState(false)
  const [acceptingId, setAcceptingId] = useState('')
  const [acceptQueueModal, setAcceptQueueModal] = useState(null)
  const [acceptExamDate, setAcceptExamDate] = useState(() => todayInVietnam())
  const [acceptRoomId, setAcceptRoomId] = useState('')
  const [remindingDiary, setRemindingDiary] = useState(false)
  const [remindModal, setRemindModal] = useState(false)
  const [remindKind, setRemindKind] = useState('UAS7')
  const [remindNote, setRemindNote] = useState('')
  const [creatingVisit, setCreatingVisit] = useState(false)
  const [newVisitModal, setNewVisitModal] = useState(false)
  const [newVisitDate, setNewVisitDate] = useState(() => todayInVietnam())
  const [newVisitRoom, setNewVisitRoom] = useState('')
  const [completeModal, setCompleteModal] = useState(null)
  const [completeInstructions, setCompleteInstructions] = useState('')
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false)

  const worklistPath = `/doctor/worklist?status=${encodeURIComponent(filter)}&limit=40${appliedSearch ? `&keyword=${encodeURIComponent(appliedSearch)}` : ''}`
  const worklist = useResource(worklistPath, { refreshKey: worklistRev, enabled: Boolean(staffId && !blockedFromEmr) })

  const tokenRef = useRef(sessionToken)
  const sessionIdRef = useRef(sessionId)
  const activeRecordIdRef = useRef(activeRecordId ? String(activeRecordId) : '')
  const workspaceControllerRef = useRef(null)
  const workspaceSeqRef = useRef(0)

  useEffect(() => {
    tokenRef.current = sessionToken
  }, [sessionToken])
  useEffect(() => {
    sessionIdRef.current = sessionId
  }, [sessionId])
  useEffect(() => {
    activeRecordIdRef.current = activeRecordId ? String(activeRecordId) : ''
  }, [activeRecordId])

  const loadWorkspace = useCallback((targetRecordId, preferredVisitId = null) => {
    const token = tokenRef.current
    const expectedSessionId = sessionId
    const targetId = targetRecordId ? String(targetRecordId) : ''
    if (!targetId || !token || (activeRecordIdRef.current && activeRecordIdRef.current !== targetId)) {
      return Promise.resolve(false)
    }
    workspaceControllerRef.current?.abort()
    const controller = new AbortController()
    workspaceControllerRef.current = controller
    const seq = ++workspaceSeqRef.current
    return requestApi(`/medical-records/${encodeURIComponent(targetId)}/workspace`, {
      token,
      signal: controller.signal,
    })
      .then((data) => {
        if (
          controller.signal.aborted
          || seq !== workspaceSeqRef.current
          || sessionIdRef.current !== expectedSessionId
          || activeRecordIdRef.current !== targetId
        ) {
          return false
        }
        const hydrated = hydrateEmrDraft(data, preferredVisitId)
        const cached = loadSessionDraft(accountId, targetId)
        const isHydratedWritable = Boolean(
          hydrated.record?.assigned && ['draft', 'in_progress'].includes(hydrated.record?.status),
        )
        if (!isHydratedWritable && cached) {
          removeSessionDraft(accountId, targetId)
        }
        const canRestoreCached = Boolean(
          isHydratedWritable
          && cached
          && String(cached.record?.id || '') === String(hydrated.record.id)
          && String(cached.visitId || '') === String(hydrated.visitId || ''),
        )
        setSnapshotState({ recordId: targetId, error: '', data })
        setWorkspaceRev((rev) => rev + 1)
        setDraft(hydrated)
        setRestorableSessionDraft(canRestoreCached ? cached : null)
        return true
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.aborted) return false
        if (seq !== workspaceSeqRef.current || sessionIdRef.current !== expectedSessionId) return false
        if (err?.status === 401) {
          signOut(expectedSessionId)
          return false
        }
        if (activeRecordIdRef.current === targetId) {
          setSnapshotState({ recordId: targetId, error: err?.message || 'Không tải được hồ sơ EMR.', data: null })
          setDraft(null)
        }
        return false
      })
      .finally(() => {
        if (workspaceControllerRef.current === controller) {
          workspaceControllerRef.current = null
        }
      })
  }, [sessionId, accountId, signOut])

  useEffect(() => {
    if (!activeRecordId || blockedFromEmr) {
      workspaceControllerRef.current?.abort()
      return undefined
    }
    loadWorkspace(activeRecordId)
    return () => {
      workspaceControllerRef.current?.abort()
    }
  }, [activeRecordId, blockedFromEmr, loadWorkspace])

  useEffect(() => {
    if (!reloadRequest?.recordId || String(reloadRequest.recordId) !== String(activeRecordId || '')) return
    loadWorkspace(reloadRequest.recordId, reloadRequest.visitId)
  }, [reloadRequest, activeRecordId, loadWorkspace])

  const activeDraft = draft && String(draft.record?.id) === String(activeRecordId) ? draft : null
  const activeSnapshot = snapshotState.recordId === String(activeRecordId) ? snapshotState.data : null
  const activeError = snapshotState.recordId === String(activeRecordId) ? snapshotState.error : ''
  const isWorkspaceLoading = Boolean(activeRecordId && !activeDraft && !activeError)

  const recordWritable = Boolean(
    canRecordsWrite
    && activeDraft?.record?.assigned
    && ['draft', 'in_progress'].includes(activeDraft?.record?.status),
  )
  const visitOwnedByCurrentDoctor = Boolean(
    activeDraft?.visitId
    && activeDraft?.visit?.doctor_id
    && String(activeDraft.visit.doctor_id) === staffId,
  )
  const canEditVisit = Boolean(recordWritable && visitOwnedByCurrentDoctor)

  const updateDraft = useCallback((updater) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = typeof updater === 'function' ? updater(prev) : updater
      if (accountId && activeRecordId && String(prev.record?.id || '') === String(activeRecordId)) {
        if (hasEmrUnsavedChanges(next, { canPatientsWrite, canEditVisit })) {
          saveSessionDraft(accountId, activeRecordId, next)
        } else {
          removeSessionDraft(accountId, activeRecordId)
        }
      }
      return next
    })
  }, [accountId, activeRecordId, canPatientsWrite, canEditVisit])

  const handleSaveDraft = useCallback(async ({ silentIfUnchanged = false, reloadAfterSave = true } = {}) => {
    if (saving) return false
    if (!activeDraft || !activeRecordId || !recordWritable) return true
    if (activeDraft.record?.type === 'MAN' && canEditVisit) {
      const provCatalog = Array.isArray(activeSnapshot?.provocation_catalog) ? activeSnapshot.provocation_catalog : []
      const provErrors = validateProvocationDraft(activeDraft.provocation, provCatalog)
      if (provErrors.length > 0) {
        notify(provErrors[0], 'error')
        return false
      }
    }
    const payload = buildWorkspacePatchPayload(activeDraft, activeDraft.baseline, {
      canPatientsWrite,
      canEditVisit,
    })
    if (!Object.keys(payload).length) {
      if (!silentIfUnchanged) notify('Chưa có thay đổi mới cần lưu.', 'info')
      return true
    }
    setSaving(true)
    try {
      const savedResult = await requestApi(`/medical-records/${encodeURIComponent(activeRecordId)}/workspace`, {
        method: 'PATCH',
        token: tokenRef.current,
        data: payload,
      })
      removeSessionDraft(accountId, activeRecordId)
      setRestorableSessionDraft(null)
      const fulfilledCount = Number(savedResult?.fulfilled_lab_items || 0)
      notify(
        fulfilledCount > 0
          ? `Đã lưu nháp bệnh án và tự động khớp hoàn tất ${fulfilledCount} mục chỉ định CLS.`
          : 'Đã lưu nháp bệnh án thành công.',
        'ok',
      )
      setWorklistRev((v) => v + 1)
      dispatchCountersRefresh()
      if (reloadAfterSave) {
        await loadWorkspace(activeRecordId, activeDraft.visitId)
      } else {
        setDraft((prev) => (prev ? commitDraftBaseline(prev) : prev))
      }
      return true
    } catch (err) {
      if (err?.status === 401) signOut(sessionIdRef.current)
      notify(err?.message || 'Lưu nháp thất bại.', 'error')
      return false
    } finally {
      setSaving(false)
    }
  }, [activeDraft, activeRecordId, activeSnapshot, recordWritable, saving, canPatientsWrite, canEditVisit, accountId, notify, signOut, loadWorkspace])

  useEffect(() => {
    if (!completeModal && !remindModal && !newVisitModal && !printPreviewOpen && !acceptQueueModal) return undefined
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setCompleteModal(null)
        setRemindModal(false)
        setNewVisitModal(false)
        setPrintPreviewOpen(false)
        setAcceptQueueModal(null)
      }
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [completeModal, remindModal, newVisitModal, printPreviewOpen, acceptQueueModal])

  useEffect(() => {
    if (!activeRecordId || !recordWritable) return undefined
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        handleSaveDraft()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeRecordId, recordWritable, handleSaveDraft])

  function openAcceptQueueModal(item) {
    if (!canAcceptQueue || acceptingId) return
    setAcceptExamDate(todayInVietnam())
    setAcceptRoomId(user?.room_id ? String(user.room_id) : '')
    setAcceptQueueModal(item)
  }

  async function handleAcceptQueueItem(event) {
    event?.preventDefault?.()
    const item = acceptQueueModal
    if (!item || !canAcceptQueue || acceptingId) return
    setAcceptingId(String(item.record_id))
    try {
      const accepted = await requestApi(`/patient-consultations/${encodeURIComponent(item.record_id)}/accept`, {
        method: 'POST',
        token: session?.token,
        data: buildAcceptQueueVisitPayload({
          examDate: acceptExamDate,
          roomId: acceptRoomId,
          fallbackDate: todayInVietnam(),
        }),
      })
      setAcceptQueueModal(null)
      notify(`Đã tiếp nhận hồ sơ #${accepted.record_id}.`, 'ok')
      setWorklistRev((v) => v + 1)
      dispatchCountersRefresh()
      navigate(`/emr/${encodeURIComponent(accepted.record_id)}`)
    } catch (err) {
      if (err?.status === 401) signOut(session?.id)
      notify(err?.message || 'Không thể nhận ca khám.', 'error')
    } finally {
      setAcceptingId('')
    }
  }

  async function handleTransitionStatus(nextStatus) {
    if (!activeRecordId || !recordWritable || saving) return
    const savedOk = await handleSaveDraft({ silentIfUnchanged: true, reloadAfterSave: false })
    if (!savedOk) return
    setSaving(true)
    try {
      const trimmedInstructions = completeInstructions.trim()
      if (nextStatus === 'completed' && trimmedInstructions) {
        await requestApi(`/medical_records/${encodeURIComponent(activeRecordId)}`, {
          method: 'PUT',
          token: tokenRef.current,
          data: { status: 'completed', instructions: trimmedInstructions },
        })
      } else {
        await requestApi(`/medical-records/${encodeURIComponent(activeRecordId)}/status`, {
          method: 'PATCH',
          token: tokenRef.current,
          data: { status: nextStatus },
        })
      }
      removeSessionDraft(accountId, activeRecordId)
      setCompleteModal(null)
      setCompleteInstructions('')
      setWorklistRev((v) => v + 1)
      dispatchCountersRefresh()
      await loadWorkspace(activeRecordId, draft?.visitId)
      notify(nextStatus === 'completed' ? 'Đã hoàn tất và khóa bệnh án.' : 'Đã bắt đầu phiên khám bệnh án.', 'ok')
    } catch (err) {
      if (err?.status === 401) {
        signOut(sessionIdRef.current)
      } else {
        await loadWorkspace(activeRecordId, activeDraft?.visitId)
      }
      notify(err?.message || 'Không thể chuyển trạng thái hồ sơ.', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleCreateFollowUpVisit(event) {
    event?.preventDefault?.()
    if (!activeRecordId || !recordWritable || creatingVisit) return
    setCreatingVisit(true)
    try {
      const created = await requestApi(`/medical-records/${encodeURIComponent(activeRecordId)}/visits`, {
        method: 'POST',
        token: session?.token,
        data: {
          ngay_kham: newVisitDate || todayInVietnam(),
          ma_phong_kham: newVisitRoom || null,
        },
      })
      await loadWorkspace(activeRecordId, created.visit_id)
      setNewVisitModal(false)
      setNewVisitRoom('')
      notify(`Đã tạo phiên tái khám #${created.visit_id}.`, 'ok')
    } catch (err) {
      if (err?.status === 401) signOut(session?.id)
      notify(err?.message || 'Không thể tạo phiên tái khám.', 'error')
    } finally {
      setCreatingVisit(false)
    }
  }

  async function handleRemindDiary(event) {
    event?.preventDefault?.()
    if (!activeRecordId || remindingDiary) return
    setRemindingDiary(true)
    try {
      await requestApi(`/medical-records/${encodeURIComponent(activeRecordId)}/remind-diary`, {
        method: 'POST',
        token: session?.token,
        data: {
          kind: remindKind,
          ...(remindNote.trim() ? { note: remindNote.trim() } : {}),
        },
      })
      setRemindModal(false)
      setRemindNote('')
      const kindLabel = remindKind === 'CA_HAI' ? 'UAS7 & AAS' : remindKind
      notify(`Đã gửi thông báo nhắc bệnh nhân ghi nhật ký (${kindLabel}).`, 'ok')
    } catch (err) {
      if (err?.status === 401) signOut(session?.id)
      notify(err?.message || 'Không thể gửi nhắc nhật ký lúc này.', 'warn')
    } finally {
      setRemindingDiary(false)
    }
  }

  async function handleSubmitCustomForm() {
    if (!activeRecordId || !canEditVisit || submittingCustomForm || saving) return
    const savedOk = await handleSaveDraft({ silentIfUnchanged: true, reloadAfterSave: false })
    if (!savedOk) return
    setSubmittingCustomForm(true)
    try {
      let targetFormId = activeDraft?.formAnswers?.form_id || null
      if (!targetFormId) {
        const ansRes = await requestApi(`/medical_records/${encodeURIComponent(activeRecordId)}/answers`, {
          token: tokenRef.current,
        })
        const formList = Array.isArray(ansRes?.forms) ? ansRes.forms : []
        const openCandidates = formList.filter((f) => (f.type === 'BENH_AN' || f.loai_mau === 'BENH_AN') && f.status === 'DANG_TRA_LOI')
        const openBenhAn = (activeDraft?.visitId
          ? openCandidates.find((f) => String(f.visit_id || '') === String(activeDraft.visitId))
          : null) || openCandidates.find((f) => !f.visit_id) || null
        targetFormId = openBenhAn?.form_id || null
      }
      if (!targetFormId) {
        notify('Cần lưu ít nhất một câu trả lời trước khi nộp phiếu chính thức.', 'warn')
        return
      }
      await requestApi(`/medical_records/${encodeURIComponent(activeRecordId)}/forms/${encodeURIComponent(targetFormId)}/submit`, {
        method: 'POST',
        token: tokenRef.current,
        data: {},
      })
      removeSessionDraft(accountId, activeRecordId)
      await loadWorkspace(activeRecordId, activeDraft?.visitId)
      notify('Đã nộp phiếu bệnh án chuyên khoa chính thức.', 'ok')
    } catch (err) {
      if (err?.status === 401) signOut(sessionIdRef.current)
      notify(err?.message || 'Không thể nộp phiếu bệnh án lúc này.', 'error')
    } finally {
      setSubmittingCustomForm(false)
    }
  }

  function openCompletionCheck() {
    if (!activeDraft) return
    const check = validateBeforeComplete(activeDraft, activeDraft.record.type)
    setCompleteInstructions(activeDraft?.visit?.common?.dan_do || '')
    setCompleteModal(check)
  }

  const worklistItems = Array.isArray(worklist.data?.items) ? worklist.data.items : []
  const todayStr = todayInVietnam()
  const visitsList = Array.isArray(activeSnapshot?.visits) ? activeSnapshot.visits : []

  if (blockedFromEmr) {
    return (
      <section className="emr-card">
        <h1 style={{ marginTop: 0 }}>Bàn khám lâm sàng EMR</h1>
        <p role="alert">
          {isAdminRole(user)
            ? 'Bàn khám lâm sàng EMR chỉ dành cho Bác sĩ điều trị. Tài khoản Quản trị viên vui lòng quản lý tài khoản tại mục Quản trị hoặc tra cứu / hủy hồ sơ tạo nhầm tại mục Hồ sơ bệnh án.'
            : isNurseRole(user)
              ? ((hasAllowedAction(user, 'patients.read') || hasAllowedAction(user, 'records.read'))
                ? 'Bàn khám kê đơn và chốt chẩn đoán EMR dành cho Bác sĩ điều trị. Điều dưỡng vui lòng hỗ trợ tra cứu bệnh nhân, theo dõi hàng đợi chờ khám và xem hồ sơ tại mục Bệnh nhân / Hồ sơ bệnh án.'
                : 'Tài khoản Điều dưỡng hiện chưa được Quản trị viên cấp quyền xem bệnh nhân hoặc hồ sơ. Vui lòng liên hệ Quản trị viên chi nhánh.')
              : 'Tài khoản không có quyền truy cập Bàn khám lâm sàng EMR.'}
        </p>
      </section>
    )
  }

  const progress = activeDraft
    ? computeEmrProgress(activeDraft, activeSnapshot?.active_template_structure || null)
    : null
  const unsavedChanges = activeDraft
    ? hasEmrUnsavedChanges(activeDraft, { canPatientsWrite, canEditVisit })
    : false
  const hasPatientSelfReport = Boolean(
    activeDraft && (
      activeSnapshot?.history?.personal_history
      || activeDraft?.baseline?.record?.common?.thoi_gian_khoi_phat_tuan
    ),
  )
  const provenance = activeDraft
    ? computeProvenanceDiff(activeDraft, activeDraft?.baseline, hasPatientSelfReport)
    : null
  const editedCount = provenance?.editedFields?.length || 0
  const provenanceSummary = editedCount > 0
    ? (
      <span className="emr-prov-badge emr-prov-badge--edited">
        {editedCount} mục đã sửa
      </span>
    )
    : (hasPatientSelfReport ? <span className="emr-prov-badge emr-prov-badge--patient">Có khai từ BN</span> : null)
  const rxLabCount = countEmrFollowUpItems(activeSnapshot)
  const attCount = activeSnapshot?.attachments?.length || 0
  const tabsMeta = activeDraft && progress
    ? [
      { key: 'A', label: 'Hành chính & BHYT', badge: `${progress.admin.filled}/${progress.admin.total}` },
      {
        key: 'B',
        label: 'Bệnh án & Khám lâm sàng',
        badge: activeDraft.record.type === 'TUY_CHINH' && !activeSnapshot?.active_template_structure
          ? 'Mẫu'
          : `${progress.clinical.percent}%`,
      },
      { key: 'C', label: 'Đơn thuốc · CLS · Tái khám', badge: String(rxLabCount) },
      { key: 'D', label: 'Ảnh tổn thương & Biểu mẫu', badge: String(attCount) },
    ]
    : []

  return (
    <div className={`emr-shell ${focusMode ? 'emr-shell--focus' : ''}`}>
      {!focusMode && (
        <aside className="emr-worklist" aria-label="Danh sách ca khám của bác sĩ">
          <div className="emr-worklist__header">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
              <strong style={{ fontSize: '0.92rem' }}>Danh sách ca khám</strong>
              <button
                type="button"
                className="secondary"
                style={{ minHeight: '1.85rem', padding: '0.15rem 0.55rem', fontSize: '0.76rem' }}
                onClick={() => setWorklistRev((v) => v + 1)}
              >
                Làm mới
              </button>
            </div>
            <Link className="button-link emr-worklist__new-btn" to="/patients/new">
              + Tiếp nhận bệnh nhân mới
            </Link>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              setAppliedSearch(searchText.trim())
            }}
            style={{ display: 'flex', gap: '0.35rem' }}
          >
            <input
              type="search"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value)
                if (!e.target.value.trim()) setAppliedSearch('')
              }}
              placeholder="Tên, SĐT, #Mã HS, HIS…"
              aria-label="Lọc nhanh danh sách ca khám"
            />
          </form>

          <div className="emr-worklist__filters" role="tablist" aria-label="Lọc trạng thái ca khám">
            {WORKLIST_FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`emr-filter-pill ${filter === key ? 'emr-filter-pill--active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {worklist.loading && <p role="status" style={{ fontSize: '0.82rem' }}>Đang tải danh sách ca…</p>}
          {worklist.error && <p role="alert" style={{ fontSize: '0.82rem' }}>{worklist.error}</p>}

          <ul className="emr-worklist__items">
            {!worklist.loading && worklistItems.length === 0 && (
              <li style={{ fontSize: '0.82rem', color: 'var(--dm-text-muted)', padding: '0.4rem 0' }}>
                Chưa có ca khám khớp với bộ lọc hiện tại.
              </li>
            )}
            {worklistItems.map((item) => (
              <EmrWorklistItem
                key={`${item.worklist_state || item.bucket || 'row'}-${item.record_id}`}
                item={item}
                isSelected={String(item.record_id) === String(activeRecordId)}
                canAcceptQueue={canAcceptQueue}
                isOwnRecord={isOwnPatientRecord(item, user)}
                acceptingId={acceptingId}
                onOpenAcceptModal={openAcceptQueueModal}
              />
            ))}
          </ul>
        </aside>
      )}

      <div className="emr-stage">
        {!activeRecordId && (
          <div className="emr-stage__body">
            <section className="emr-card">
              <h1 style={{ marginTop: 0 }}>Bàn khám lâm sàng EMR</h1>
              <p>
                Chọn bệnh nhân trong Danh sách ca khám để bắt đầu làm việc.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginTop: '0.85rem' }}>
                <Link className="button-link" to="/patients/new">+ Tiếp nhận bệnh nhân mới</Link>
              </div>
            </section>
          </div>
        )}

        {activeRecordId && isWorkspaceLoading && (
          <div className="emr-stage__body">
            <ResourceState loading error="" retry={() => loadWorkspace(activeRecordId)} />
          </div>
        )}
        {activeRecordId && activeError && !activeDraft && (
          <div className="emr-stage__body">
            <ResourceState loading={false} error={activeError} retry={() => loadWorkspace(activeRecordId)} />
          </div>
        )}

        {activeRecordId && activeDraft && (
          <>
            <EmrPatientBanner
              draft={activeDraft}
              snapshot={activeSnapshot}
              todayDate={todayStr}
              focusMode={focusMode}
              onToggleFocus={() => setFocusMode((v) => !v)}
              onPrint={() => setPrintPreviewOpen(true)}
              onRemindDiary={recordWritable ? () => setRemindModal(true) : null}
              remindingDiary={remindingDiary}
              activeTab={activeTab}
              onSelectTab={setActiveTab}
              tabsMeta={tabsMeta}
              visitsList={visitsList}
              selectedVisitId={activeDraft.visitId || ''}
              onSelectVisit={(chosenId) => {
                if (String(chosenId) === String(activeDraft.visitId || '')) return
                if (hasEmrUnsavedChanges(activeDraft, { canPatientsWrite, canEditVisit })) {
                  if (typeof window !== 'undefined' && !window.confirm('Bạn có thay đổi chưa lưu ở phiên khám hiện tại. Bỏ thay đổi và chuyển phiên khám?')) {
                    return
                  }
                }
                removeSessionDraft(accountId, activeRecordId)
                setRestorableSessionDraft(null)
                setDraft(hydrateEmrDraft(activeSnapshot, chosenId))
              }}
              recordWritable={recordWritable}
              onCreateVisit={() => {
                setNewVisitDate(todayStr)
                setNewVisitRoom(activeDraft?.visit?.ma_phong_kham ? String(activeDraft.visit.ma_phong_kham) : '')
                setNewVisitModal(true)
              }}
              creatingVisit={creatingVisit}
              staffId={staffId}
              provenanceSummary={provenanceSummary}
              inlineClassification={(
                <EmrClassificationCard
                  recordId={activeRecordId}
                  recordType={activeDraft.record.type}
                  classifications={activeSnapshot?.forms?.classifications}
                  pendingClassifications={activeSnapshot?.forms?.pending_classifications}
                  writable={recordWritable}
                  compact
                  onConfirmed={() => loadWorkspace(activeRecordId, activeDraft.visitId)}
                />
              )}
            />

            <div className="emr-stage__body">
            {restorableSessionDraft && (
              <div className="emr-alert emr-alert--info emr-screen-only" role="status">
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span>Phát hiện bản nháp chưa lưu trên phiên trình duyệt này cho Hồ sơ #{activeRecordId}.</span>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const fresh = hydrateEmrDraft(activeSnapshot, restorableSessionDraft.visitId)
                        setDraft(mergeRestoredSessionDraft(fresh, restorableSessionDraft))
                        setRestorableSessionDraft(null)
                        notify('Đã khôi phục bản nháp phiên làm việc.', 'ok')
                      }}
                    >
                      Khôi phục bản nháp
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        removeSessionDraft(accountId, activeRecordId)
                        setRestorableSessionDraft(null)
                      }}
                    >
                      Bỏ qua
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!recordWritable && activeDraft.record.status !== 'cancelled' && (
              <div className="emr-alert emr-alert--warn emr-screen-only" role="status">
                {activeDraft.record.status === 'completed'
                  ? 'Hồ sơ đã hoàn tất và khóa chỉnh sửa (chế độ chỉ đọc & in A4).'
                  : 'Hồ sơ đang ở chế độ chỉ đọc đối với tài khoản hiện tại.'}
              </div>
            )}
            {recordWritable && !visitOwnedByCurrentDoctor && (
              <div className="emr-alert emr-alert--warn emr-screen-only" role="status">
                Phiên khám #{activeDraft.visitId} do bác sĩ khác thực hiện nên dữ liệu cấp phiên khám được khóa chỉ đọc. Bạn có thể chuyển về phiên khám của mình hoặc tạo phiên tái khám mới.
              </div>
            )}

            {recordWritable && ['draft', 'in_progress'].includes(activeDraft.record.status) && (
              <details className="emr-screen-only" style={{ marginBottom: '0.6rem' }}>
                <summary>Hủy hồ sơ bệnh án (khi lập nhầm hoặc người bệnh không tiếp tục khám)</summary>
                <div style={{ marginTop: '0.5rem' }}>
                  <RecordCancelAction
                    record={{
                      ma_ho_so: activeRecordId,
                      trang_thai: activeDraft.record.status,
                      assigned_to_current_doctor: Boolean(activeDraft.record.assigned),
                    }}
                    onCancelled={() => {
                      removeSessionDraft(accountId, activeRecordId)
                      setWorklistRev((v) => v + 1)
                      dispatchCountersRefresh()
                      loadWorkspace(activeRecordId, activeDraft.visitId)
                    }}
                  />
                </div>
              </details>
            )}
            <div className="emr-screen-only">
              {activeTab === 'A' && (
                <EmrAdminTab
                  draft={activeDraft}
                  canEditPatient={Boolean(recordWritable && canPatientsWrite)}
                  canEditRecord={recordWritable}
                  todayDate={todayStr}
                  onChange={updateDraft}
                />
              )}

              {activeTab === 'B' && (
                clinicalRenderer
                  ? clinicalRenderer({
                      draft: activeDraft,
                      snapshot: activeSnapshot,
                      canEditRecord: recordWritable,
                      canEditVisit,
                      onChange: updateDraft,
                    })
                  : activeDraft.record.type === 'MAN'
                    ? (
                      <EmrManSteps
                        draft={activeDraft}
                        snapshot={activeSnapshot}
                        canEditRecord={recordWritable}
                        canEditVisit={canEditVisit}
                        activeStep={activeStep}
                        onStepChange={setActiveStep}
                        showAllSteps={stepShowAll}
                        onShowAllChange={setStepShowAll}
                        hideInlineStepNav
                        progress={progress}
                        onChange={updateDraft}
                      />
                    )
                    : activeDraft.record.type === 'CAP'
                      ? (
                        <EmrCapSteps
                          draft={activeDraft}
                          snapshot={activeSnapshot}
                          canEditRecord={recordWritable}
                          canEditVisit={canEditVisit}
                          activeStep={activeStep}
                          onStepChange={setActiveStep}
                          showAllSteps={stepShowAll}
                          onShowAllChange={setStepShowAll}
                          hideInlineStepNav
                          progress={progress}
                          onChange={updateDraft}
                        />
                      )
                      : (
                        <EmrCustomSteps
                          key={`${activeRecordId}-${activeDraft.visitId || ''}`}
                          templateStructure={activeSnapshot?.active_template_structure}
                          answers={activeDraft.formAnswers?.answers || {}}
                          formId={activeDraft.formAnswers?.form_id || null}
                          formStatus={activeDraft.formAnswers?.status || 'DANG_TRA_LOI'}
                          writable={Boolean(canEditVisit && activeDraft.formAnswers?.status === 'DANG_TRA_LOI')}
                          submitting={submittingCustomForm || saving}
                          onSubmitForm={canEditVisit ? handleSubmitCustomForm : null}
                          onChangeAnswer={(code, val) => updateDraft((prev) => ({
                            ...prev,
                            formAnswers: {
                              ...prev.formAnswers,
                              answers: { ...(prev.formAnswers?.answers || {}), [code]: val },
                            },
                          }))}
                        />
                      )
              )}

              {activeTab === 'C' && (
                followUpRenderer
                  ? followUpRenderer({
                      draft: activeDraft,
                      snapshot: activeSnapshot,
                      canEditVisit,
                      onChange: updateDraft,
                      onReloadWorkspace: () => setReloadRequest((prev) => ({
                        recordId: activeRecordId,
                        visitId: activeDraft.visitId,
                        nonce: (prev?.nonce || 0) + 1,
                      })),
                    })
                  : (
                    <EmrFollowUpTab
                      draft={activeDraft}
                      snapshot={activeSnapshot}
                      canEditVisit={canEditVisit}
                      workspaceRevision={workspaceRev}
                      onChange={updateDraft}
                      onReloadWorkspace={() => loadWorkspace(activeRecordId, activeDraft.visitId)}
                    />
                  )
              )}

              {activeTab === 'D' && (
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  {activeDraft.record.type === 'MAN' && (
                    <EmrLesionProgressionPanel
                      recordId={activeRecordId}
                      episodes={activeSnapshot?.chronic?.lesion_episodes}
                      writable={Boolean(recordWritable && hasAllowedAction(user, 'lesions.write'))}
                      refreshKey={workspaceRev}
                      onReloadWorkspace={() => loadWorkspace(activeRecordId, activeDraft.visitId)}
                    />
                  )}
                  <MediaPanel
                    key={`emr-media-${activeRecordId}`}
                    recordPath={`/medical-records/${encodeURIComponent(activeRecordId)}`}
                    writable={Boolean(recordWritable && canMediaWrite)}
                    onAttachmentsChanged={() => loadWorkspace(activeRecordId, activeDraft.visitId)}
                  />
                  <RecordAnswersPanel
                    recordId={activeRecordId}
                    recordType={activeDraft.record.type}
                    initialTemplateId={activeDraft.record.initial_template_id}
                    excludeBenhAn={activeDraft.record.type === 'TUY_CHINH'}
                    writable={recordWritable}
                  />
                </div>
              )}
            </div>
            </div>

            {(recordWritable || (activeTab === 'B' && !stepShowAll && activeDraft.record.type !== 'TUY_CHINH')) && (
              <EmrActionBar
                recordWritable={recordWritable}
                recordStatus={activeDraft.record.status}
                activeTab={activeTab}
                stepShowAll={stepShowAll}
                recordType={activeDraft.record.type}
                activeStep={activeStep}
                draft={activeDraft}
                hasUnsavedChanges={unsavedChanges}
                saving={saving}
                onStepChange={setActiveStep}
                onSaveDraft={() => handleSaveDraft()}
                onStartExam={() => handleTransitionStatus('in_progress')}
                onOpenComplete={openCompletionCheck}
              />
            )}

            {completeModal && (
              <div
                className="dm-modal-backdrop"
                onMouseDown={(e) => { if (e.target === e.currentTarget) setCompleteModal(null) }}
              >
                <div className="dm-modal-card" role="dialog" aria-modal="true" aria-label="Kiểm tra trước khi hoàn tất bệnh án">
                  <div className="dm-modal-header">
                    <strong>Kiểm tra chất lượng hồ sơ trước khi hoàn tất (#{activeRecordId})</strong>
                    <button type="button" className="secondary" onClick={() => setCompleteModal(null)}>Đóng</button>
                  </div>

                  {completeModal.hardErrors.length > 0 && (
                    <div className="emr-alert emr-alert--danger" role="alert">
                      <strong>Bắt buộc bổ sung trước khi khóa hồ sơ ({completeModal.hardErrors.length}):</strong>
                      <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem' }}>
                        {completeModal.hardErrors.map((msg, i) => <li key={i}>{msg}</li>)}
                      </ul>
                    </div>
                  )}

                  {completeModal.softWarnings.length > 0 && (
                    <div className="emr-alert emr-alert--warn" role="status">
                      <strong>Khuyến nghị lâm sàng ({completeModal.softWarnings.length} mục còn trống — vẫn cho phép chốt nếu bác sĩ xác nhận):</strong>
                      <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem' }}>
                        {completeModal.softWarnings.map((msg, i) => <li key={i}>{msg}</li>)}
                      </ul>
                    </div>
                  )}

                  {completeModal.hardErrors.length === 0 && completeModal.softWarnings.length === 0 && (
                    <div className="emr-alert emr-alert--ok" role="status">
                      Đầy đủ các mục chẩn đoán, tóm tắt lâm sàng và lịch hẹn tái khám. Hồ sơ sau khi hoàn tất sẽ chuyển sang chỉ đọc.
                    </div>
                  )}

                  {completeModal.hardErrors.length === 0 && (
                    <label style={{ display: 'grid', gap: '0.3rem', marginTop: '0.75rem' }}>
                      <span>Lời dặn kết luận khi chốt bệnh án (tùy chọn — lưu vào dặn dò sau khám)</span>
                      <textarea
                        rows={3}
                        maxLength={8000}
                        value={completeInstructions}
                        onChange={(e) => setCompleteInstructions(e.target.value)}
                        placeholder="VD: Dùng thuốc đều đặn, tái khám sau 2 tuần nếu còn sẩn phù…"
                      />
                    </label>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.9rem' }}>
                    <button type="button" className="secondary" onClick={() => setCompleteModal(null)}>
                      Quay lại chỉnh sửa
                    </button>
                    {completeModal.hardErrors.length === 0 && (
                      <button type="button" disabled={saving} onClick={() => handleTransitionStatus('completed')}>
                        {saving ? 'Đang hoàn tất…' : 'Xác nhận hoàn tất & khóa hồ sơ'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {remindModal && (
              <div
                className="dm-modal-backdrop"
                onMouseDown={(e) => { if (e.target === e.currentTarget) setRemindModal(false) }}
              >
                <form className="dm-modal-card intake-form" role="dialog" aria-modal="true" aria-label="Nhắc bệnh nhân ghi nhật ký" onSubmit={handleRemindDiary}>
                  <div className="dm-modal-header">
                    <strong>Nhắc ghi nhật ký theo dõi (#{activeRecordId})</strong>
                    <button type="button" className="secondary" onClick={() => setRemindModal(false)}>Đóng</button>
                  </div>
                  <label>Loại nhật ký cần nhắc
                    <select value={remindKind} onChange={(e) => setRemindKind(e.target.value)}>
                      <option value="UAS7">Nhật ký điểm mề đay UAS7</option>
                      <option value="AAS">Nhật ký phù mạch AAS</option>
                      <option value="CA_HAI">Cả hai nhật ký UAS7 &amp; AAS</option>
                    </select>
                  </label>
                  <label>Lời nhắn thêm cho người bệnh (tùy chọn)
                    <textarea rows={2} maxLength={500} value={remindNote} onChange={(e) => setRemindNote(e.target.value)} placeholder="VD: Nhớ ghi đủ điểm sáng/tối trước buổi tái khám tuần sau…" />
                  </label>
                  <div className="confirm-actions-row">
                    <button type="button" className="secondary" disabled={remindingDiary} onClick={() => setRemindModal(false)}>Hủy</button>
                    <button type="submit" disabled={remindingDiary}>{remindingDiary ? 'Đang gửi…' : 'Gửi thông báo nhắc'}</button>
                  </div>
                </form>
              </div>
            )}

            {newVisitModal && (
              <div
                className="dm-modal-backdrop"
                onMouseDown={(e) => { if (e.target === e.currentTarget) setNewVisitModal(false) }}
              >
                <form className="dm-modal-card intake-form" role="dialog" aria-modal="true" aria-label="Tạo phiên tái khám mới" onSubmit={handleCreateFollowUpVisit}>
                  <div className="dm-modal-header">
                    <strong>Tạo phiên khám mới cho Hồ sơ #{activeRecordId}</strong>
                    <button type="button" className="secondary" onClick={() => setNewVisitModal(false)}>Đóng</button>
                  </div>
                  <label>Ngày khám
                    <input type="date" required value={newVisitDate} onChange={(e) => setNewVisitDate(e.target.value)} />
                  </label>
                  <RoomPicker name="ma_phong_kham" label="Phòng khám (tùy chọn)" value={newVisitRoom} onChange={setNewVisitRoom} />
                  <div className="confirm-actions-row">
                    <button type="button" className="secondary" disabled={creatingVisit} onClick={() => setNewVisitModal(false)}>Hủy</button>
                    <button type="submit" disabled={creatingVisit}>{creatingVisit ? 'Đang tạo…' : 'Tạo phiên mới'}</button>
                  </div>
                </form>
              </div>
            )}

            {printPreviewOpen && (
              <div className="dm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Xem trước bản in A4 bệnh án" onClick={(e) => { if (e.target === e.currentTarget) setPrintPreviewOpen(false) }}>
                <div className="dm-modal-card" style={{ width: 'min(880px, 96vw)', maxHeight: '90vh', overflow: 'auto' }}>
                  <div className="dm-modal-header">
                    <h3 style={{ margin: 0 }}>Xem trước phiếu tóm tắt bệnh án (A4)</h3>
                    <div className="confirm-actions-row">
                      <button type="button" onClick={() => window.print()}>In ngay (Ctrl+P)</button>
                      <button type="button" className="secondary" onClick={() => setPrintPreviewOpen(false)}>Đóng</button>
                    </div>
                  </div>
                  <EmrPrintSheet
                    draft={activeDraft}
                    snapshot={activeSnapshot}
                    doctorName={user?.full_name || ''}
                    preview
                  />
                </div>
              </div>
            )}

            <EmrPrintSheet
              draft={activeDraft}
              snapshot={activeSnapshot}
              doctorName={user?.full_name || ''}
            />
          </>
        )}
      </div>

      {acceptQueueModal && (
        <div
          className="dm-modal-backdrop"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setAcceptQueueModal(null) }}
        >
          <form
            className="dm-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`Tiếp nhận hồ sơ #${acceptQueueModal.record_id}`}
            onSubmit={handleAcceptQueueItem}
          >
            <div className="dm-modal-header">
              <strong>Tiếp nhận ca khám #{acceptQueueModal.record_id} · {acceptQueueModal.full_name}</strong>
              <button type="button" className="secondary" onClick={() => setAcceptQueueModal(null)}>Đóng</button>
            </div>
            <p style={{ marginTop: 0, fontSize: '0.84rem', color: 'var(--dm-text-secondary)' }}>
              Chọn ngày khám và phòng khám tiếp nhận (không bắt buộc) để mở Bàn khám EMR.
            </p>
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <label className="emr-field">
                <span className="emr-field__label">Ngày khám</span>
                <input
                  type="date"
                  required
                  value={acceptExamDate}
                  onChange={(e) => setAcceptExamDate(e.target.value)}
                />
              </label>
              <RoomPicker
                name="accept_room_id"
                label="Phòng khám tiếp nhận (không bắt buộc)"
                value={acceptRoomId}
                onChange={setAcceptRoomId}
              />
            </div>
            <div className="confirm-actions-row" style={{ marginTop: '0.9rem', justifyContent: 'flex-end' }}>
              <button type="button" className="secondary" disabled={Boolean(acceptingId)} onClick={() => setAcceptQueueModal(null)}>
                Hủy
              </button>
              <button type="submit" disabled={Boolean(acceptingId)}>
                {acceptingId ? 'Đang nhận ca…' : 'Xác nhận nhận ca & Mở Bàn khám'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
