import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { requestApi } from '../../shared/api/business.js'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useResource } from '../../shared/use-resource.js'
import { RoomPicker } from '../../shared/ui/CatalogPickers.jsx'
import { Pagination, ResourceState } from '../../shared/ui/DataView.jsx'
import { ReadbackPanel } from '../../shared/ui/ReadbackPanel.jsx'
import { showValue } from '../../shared/ui/format-value.js'
import { useSession } from '../auth/context.js'
import { canAccessEmr, canActAsTreatingDoctor, hasAllAllowedActions, isAdminRole, isDoctorRole, isNurseRole, isOwnPatientRecord } from '../auth/session.js'
import { todayInVietnam } from '../patient-portal/portal.js'

const QUEUE_PAGE_SIZE = 20

const RECORD_READBACK_FIELDS = [
  ['ma_ho_so', 'Mã hồ sơ'],
  ['ma_benh_nhan', 'Mã bệnh nhân'],
  ['loai_benh_an', 'Loại bệnh án'],
  ['trang_thai', 'Trạng thái'],
  ['has_visit', 'Đã tạo phiên khám', { type: 'boolean' }],
  ['assigned_to_current_doctor', 'Đã phân công cho bạn', { type: 'boolean' }],
]

function acceptRecordId(formKey, context) {
  if (context?.record_id) return String(context.record_id)
  return formKey.startsWith('accept:') ? formKey.slice('accept:'.length) : formKey
}

function PendingAcceptRecoveryCard({ entry, recovery, refreshQueue, onAccepted }) {
  const { session } = useSession()
  const latch = recovery.forKey(entry.formKey)
  const recordId = acceptRecordId(entry.formKey, entry.context)
  const patientLabel = [
    entry.context?.full_name,
    entry.context?.patient_id ? `BN #${entry.context.patient_id}` : '',
    entry.context?.loai_benh_an,
    entry.context?.ngay_kham ? `ngày khám ${entry.context.ngay_kham}` : '',
  ].filter(Boolean).join(' · ')

  async function verifyAcceptStatus({ signal } = {}) {
    try {
      return await requestApi(`/medical-records/${encodeURIComponent(recordId)}`, { token: session?.token, signal })
    } catch (failure) {
      if (failure?.status === 404) {
        const queueData = await refreshQueue({ signal })
        const stillQueued = Array.isArray(queueData?.items) && queueData.items.some((row) => String(row.record_id) === String(recordId))
        if (stillQueued) {
          return {
            ma_ho_so: recordId,
            ma_benh_nhan: entry.context?.patient_id || null,
            loai_benh_an: entry.context?.loai_benh_an || null,
            trang_thai: 'draft',
            has_visit: false,
            assigned_to_current_doctor: false,
            _uncommitted_in_queue: true,
          }
        }
      }
      throw failure
    }
  }

  const readback = latch.conflict
    ? {
        mode: 'update',
        validate: (data) => Array.isArray(data?.items),
      }
    : {
        mode: 'create',
        expectedIdField: 'ma_ho_so',
        expectedId: recordId,
        fields: RECORD_READBACK_FIELDS,
        validate: (data) =>
          String(data?.ma_ho_so) === String(recordId) && (
            (data?.assigned_to_current_doctor === true && data?.has_visit === true) ||
            data?._uncommitted_in_queue === true
          ),
        onConfirmed: (verified) => {
          if (verified?._uncommitted_in_queue) {
            refreshQueue()
            return
          }
          onAccepted({ record_id: recordId })
        },
      }

  return (
    <article className="recovery-card" aria-label={`Phục hồi nhận ca hồ sơ #${recordId}`}>
      <h3>Phục hồi nhận ca cho hồ sơ #{recordId}</h3>
      {patientLabel && <p>Ngữ cảnh đã gửi: {patientLabel}</p>}
      <p role="alert" className="error">
        {latch.conflict
          ? `Hồ sơ #${recordId} gặp xung đột khi tiếp nhận (409 — có thể bác sĩ khác vừa nhận ca hoặc trạng thái hồ sơ đã thay đổi). Hãy bấm Đọc lại dữ liệu để làm mới hàng đợi.`
          : `Kết quả nhận ca cho hồ sơ #${recordId} chưa xác định rõ (lỗi máy chủ hoặc mất kết nối). Chỉ xác nhận được khi đọc đúng hồ sơ #${recordId} đã được phân công cho bạn hoặc còn chờ trên hàng đợi.`}
      </p>
      <ReadbackPanel recovery={latch} reload={latch.conflict ? refreshQueue : verifyAcceptStatus} config={readback} />
    </article>
  )
}

function QueueRowAcceptForm({ item, recovery, onAccepted }) {
  const id = useId()
  const latch = recovery.forKey(`accept:${item.record_id}`)
  const mutation = useMutation(
    `/patient-consultations/${encodeURIComponent(item.record_id)}/accept`,
    'POST',
    (data) => onAccepted(data),
    {
      recovery: latch,
      kind: 'create',
      validateResponse: (data) =>
        String(data?.record_id) === String(item.record_id) &&
        typeof data?.visit_id === 'string' &&
        /^[1-9]\d*$/.test(data.visit_id),
    },
  )

  function submit(event) {
    event.preventDefault()
    if (mutation.pending || mutation.requiresReadback) return
    const form = new FormData(event.currentTarget)
    const ngay_kham = String(form.get('date') || '')
    const ma_phong_kham = String(form.get('room') || '').trim() || null
    mutation.save(
      {
        visit: {
          ngay_kham,
          ma_phong_kham,
        },
      },
      {
        record_id: String(item.record_id),
        patient_id: String(item.patient_id ?? ''),
        full_name: String(item.full_name ?? ''),
        loai_benh_an: String(item.loai_benh_an ?? ''),
        ngay_kham,
        ma_phong_kham: ma_phong_kham || '',
      },
    )
  }

  return <details>
    <summary>Nhận ca khám #{item.record_id}</summary>
    <form key={latch.generation} className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}>
        <legend>Tiếp nhận hồ sơ #{item.record_id} ({item.full_name})</legend>
        <label htmlFor={`${id}-date`}>Ngày khám
          <input id={`${id}-date`} name="date" type="date" required defaultValue={todayInVietnam()} />
        </label>
        <RoomPicker id={`${id}-room`} name="room" />
        <button type="submit">{mutation.pending ? 'Đang nhận ca…' : 'Xác nhận nhận ca khám'}</button>
      </fieldset>
      {!latch.locked && mutation.error && <p role="alert" className="error">{mutation.error}</p>}
      {latch.locked && (
        <p role="status">Thao tác nhận ca cho hồ sơ #{item.record_id} đang chờ đối soát ở mục Khôi phục phía trên.</p>
      )}
    </form>
  </details>
}

export function ConsultationQueuePage() {
  const { session } = useSession()
  const user = session?.user
  const adminRole = isAdminRole(user)
  const nurseRole = isNurseRole(user)
  const lacksExplicitAction = Array.isArray(user?.allowed_actions) && !hasAllAllowedActions(user, ['patients.write', 'records.write'])
  const canQueryQueue = !adminRole && !lacksExplicitAction
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const recovery = useMutationRecovery('consultation-queue')
  const state = useResource(`/patient-consultations/queue?page=${page}&limit=${QUEUE_PAGE_SIZE}`, { enabled: canQueryQueue })
  const items = state.data?.items
  const total = state.data?.total
  const lastPage = Number.isSafeInteger(total) && total >= 0
    ? Math.max(1, Math.ceil(total / QUEUE_PAGE_SIZE))
    : page
  if (canQueryQueue && Array.isArray(items) && page > lastPage) {
    setPage(lastPage)
  }
  const unresolvedAccepts = recovery
    .listUnresolved()
    .filter((entry) => entry.formKey.startsWith('accept:') && entry.lockMode !== null)

  if (!canQueryQueue) {
    return (
      <section>
        <Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link>
        <h1>Hàng đợi bệnh nhân chờ tiếp nhận</h1>
        <p role="alert">
          {adminRole
            ? 'Hàng đợi tiếp nhận lâm sàng chỉ dành cho Bác sĩ điều trị và Điều dưỡng hỗ trợ phòng khám.'
            : 'Tài khoản hiện chưa được cấp quyền truy cập hàng đợi tiếp nhận lâm sàng.'}
        </p>
      </section>
    )
  }

  const acceptRecord = (data) => navigate(isDoctorRole(user) ? `/emr/${encodeURIComponent(data.record_id)}` : `/medical-records/${encodeURIComponent(data.record_id)}`)
  const refreshQueue = ({ signal } = {}) => state.refetch({ signal })

  return <section>
    <Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link>
    <div className="page-header-row">
      <h1>{nurseRole ? 'Hàng đợi bệnh nhân chờ khám' : 'Hàng đợi bệnh nhân chờ tiếp nhận'}</h1>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        {canAccessEmr(user) && <Link className="button-link" to="/emr">Mở Bàn khám EMR</Link>}
        <button type="button" className="secondary" disabled={state.loading} onClick={() => state.refetch().catch(() => {})}>
          {state.loading ? 'Đang tải…' : 'Làm mới hàng đợi'}
        </button>
      </div>
    </div>
    {unresolvedAccepts.length > 0 && (
      <section aria-label="Thao tác nhận ca đang chờ đối soát">
        <h2>Thao tác nhận ca đang chờ đối soát ({unresolvedAccepts.length})</h2>
        {unresolvedAccepts.map((entry) => (
          <PendingAcceptRecoveryCard
            key={entry.formKey}
            entry={entry}
            recovery={recovery}
            refreshQueue={refreshQueue}
            onAccepted={acceptRecord}
          />
        ))}
      </section>
    )}
    <ResourceState {...state} />
    {!state.loading && !state.error && (
      !Array.isArray(items) ? (
        <p role="alert">Phản hồi hàng đợi không hợp lệ.</p>
      ) : (
        <>
          {items.length === 0 ? (
            <p>
              {page > 1
                ? 'Trang này hiện không có hồ sơ nào đang chờ tiếp nhận. Dùng nút Trước bên dưới để quay lại trang trước.'
                : 'Hiện không có hồ sơ nào đang chờ tiếp nhận.'}
            </p>
          ) : (
            <div className="table-scroll">
              <table>
                <caption className="sr-only">Hàng đợi bệnh nhân chờ tiếp nhận</caption>
                <thead>
                  <tr>
                    <th scope="col">Mã hồ sơ</th>
                    <th scope="col">Họ tên</th>
                    <th scope="col">SĐT</th>
                    <th scope="col">Mẫu khai báo</th>
                    <th scope="col">Thời gian gửi</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={String(item.record_id)}>
                      <td>#{showValue(item.record_id)}</td>
                      <td>{showValue(item.full_name)}</td>
                      <td className="tabular-nums">{item.phone_masked || '—'}</td>
                      <td>{showValue(item.loai_benh_an)}</td>
                      <td className="tabular-nums">{item.submitted_at ? showValue(item.submitted_at) : 'Tự khai (chưa có tệp/phiếu)'}</td>
                      <td>{showValue(item.status)}</td>
                      <td>
                        {!canActAsTreatingDoctor(user) ? (
                          <span style={{ color: 'var(--dm-text-muted)', fontSize: '0.86rem' }}>Chờ bác sĩ tiếp nhận</span>
                        ) : isOwnPatientRecord(item, user) ? (
                          <span style={{ color: 'var(--dm-text-muted)', fontSize: '0.86rem' }}>Hồ sơ của chính bạn (không tự nhận ca)</span>
                        ) : (
                          <QueueRowAcceptForm
                            item={item}
                            recovery={recovery}
                            onAccepted={acceptRecord}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} total={total} limit={QUEUE_PAGE_SIZE} onChange={setPage} title="hàng đợi tiếp nhận" />
        </>
      )
    )}
  </section>
}
