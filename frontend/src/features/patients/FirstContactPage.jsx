import { useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { RoomPicker } from '../../shared/ui/CatalogPickers.jsx'
import { FieldDetails } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useSession } from '../auth/context.js'
import { hasAllAllowedActions, isAdminRole, isDoctorRole, isNurseRole } from '../auth/session.js'
import { todayInVietnam } from '../patient-portal/portal.js'

export function FirstContactPage() {
  const { session } = useSession()
  const [version, setVersion] = useState(0)
  const recovery = useMutationRecovery('first-contact')
  const user = session?.user
  const lacksExplicitAction = Array.isArray(user?.allowed_actions) && !hasAllAllowedActions(user, ['patients.write', 'records.write'])
  if (isAdminRole(user) || isNurseRole(user) || lacksExplicitAction) {
    return (
      <section>
        <Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link>
        <h1>Tiếp nhận tài khoản bệnh nhân lần đầu</h1>
        <p role="alert">Chức năng tiếp nhận khám lần đầu và đứng tên bác sĩ điều trị chỉ dành cho vai trò Bác sĩ.</p>
      </section>
    )
  }
  return <FirstContact key={version} recovery={recovery} reset={() => setVersion((value) => value + 1)} />
}
function FirstContact({ reset, recovery }) {
  const [candidate, setCandidate] = useState(null), [contact, setContact] = useState(null)
  const [selectedPendingKey, setSelectedPendingKey] = useState(null)
  const lookupInput = useRef(null)
  const id = useId()
  const unresolved = recovery.listUnresolved().filter((entry) => entry.context?.candidate?.patient_id)
  const activePending = unresolved.find((entry) => entry.formKey === selectedPendingKey) || unresolved[0] || null
  const activeCandidate = candidate || activePending?.context?.candidate || null
  const activeContact = contact || activePending?.context?.contact || null

  const mutation = useMutation('/patients/first-contact/lookup', 'POST', (data) => {
    setContact(lookupInput.current)
    setCandidate(data)
  }, {
    kind: 'lookup',
    validateResponse: (data) => typeof data?.patient_id === 'string' && /^[1-9]\d*$/.test(data.patient_id),
  })
  function submit(event) {
    event.preventDefault()
    if (mutation.pending) return
    const form = new FormData(event.currentTarget), input = { username: String(form.get('username')).trim(), phone: String(form.get('phone')) }
    lookupInput.current = input; mutation.save(input)
  }
  function handleFullReset() {
    lookupInput.current = null
    setCandidate(null)
    setContact(null)
    setSelectedPendingKey(null)
    reset()
  }
  return <section><Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link><h1>Tiếp nhận tài khoản bệnh nhân lần đầu</h1>
    {unresolved.length > 1 && (
      <div role="status">
        <p>Có {unresolved.length} ca tiếp nhận lần đầu đang chờ đối soát:</p>
        {unresolved.map((entry) => (
          <button key={entry.formKey} type="button" className="secondary" onClick={() => { setCandidate(null); setContact(null); setSelectedPendingKey(entry.formKey) }}>
            Đối soát bệnh nhân {entry.context.candidate.patient_id} ({entry.context.candidate.full_name})
          </button>
        ))}
      </div>
    )}
    {activeCandidate ? <>
      {activePending && !candidate && <p role="status">Tiếp nhận đang chờ đối soát từ thao tác trước.</p>}
      <FieldDetails record={activeCandidate} fields={[['patient_id', 'Mã bệnh nhân'], ['full_name', 'Họ tên'], ['birth_date', 'Ngày sinh'], ['gender', 'Giới tính']]} />
      <FirstIntake
        candidate={activeCandidate}
        contact={activeContact}
        reset={handleFullReset}
        recovery={recovery.forKey(`patient:${activeCandidate.patient_id}`)}
      />
    </> : <form className="intake-form" onSubmit={submit} aria-busy={mutation.pending}>
      <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Thông tin khớp chính xác</legend>
        <label htmlFor={`${id}-username`}>Tên đăng nhập bệnh nhân<input id={`${id}-username`} name="username" required maxLength={100} autoComplete="off" /></label>
        <label htmlFor={`${id}-phone`}>Số điện thoại bệnh nhân<input id={`${id}-phone`} name="phone" required pattern="[0-9]{10}" maxLength={10} inputMode="numeric" autoComplete="off" /></label>
        <button type="submit">Tra cứu tài khoản chưa có hồ sơ</button>
      </fieldset><MutationStatus mutation={mutation} reload={handleFullReset} />
    </form>}
  </section>
}
function FirstIntake({ candidate, contact, reset, recovery }) {
  const { session } = useSession()
  const id = useId(), navigate = useNavigate()
  const mutation = useMutation(`/patients/${encodeURIComponent(candidate.patient_id)}/first-contact`, 'POST', (data) => {
    navigate(isDoctorRole(session?.user) ? `/emr/${encodeURIComponent(data.record_id)}` : `/medical-records/${encodeURIComponent(data.record_id)}`)
  }, {
    recovery,
    kind: 'create',
    validateResponse: (data) => typeof data?.record_id === 'string' && /^[1-9]\d*$/.test(data.record_id),
  })
  const visitSnapshot = recovery?.context?.visitInput || {}
  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const visitInput = { type: String(form.get('type') || 'CAP'), date: String(form.get('date') || ''), room: String(form.get('room') || '') }
    mutation.save(
      { ...contact, record: { loai_benh_an: visitInput.type }, visit: { ngay_kham: visitInput.date, ma_phong_kham: visitInput.room || null } },
      { candidate, contact, visitInput },
    )
  }
  const readback = {
    path: `/patients/${encodeURIComponent(candidate.patient_id)}/medical-records`,
    paginated: true,
    mode: 'create',
    requireSelection: true,
    idField: 'ma_ho_so',
    columns: [['ma_ho_so', 'Mã hồ sơ'], ['loai_benh_an', 'Loại'], ['trang_thai', 'Trạng thái']],
    onConfirmed: () => reset(),
  }
  return <form key={recovery?.generation || 0} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
    <fieldset disabled={mutation.pending || mutation.requiresReadback}><legend>Hồ sơ và phiên khám đầu tiên</legend>
      <label htmlFor={`${id}-type`}>Loại bệnh án<select id={`${id}-type`} name="type" required defaultValue={visitSnapshot.type || 'CAP'}><option value="CAP">Mề đay cấp</option><option value="MAN">Mề đay mạn</option></select></label>
      <label htmlFor={`${id}-date`}>Ngày khám<input id={`${id}-date`} name="date" type="date" required defaultValue={visitSnapshot.date || todayInVietnam()} /></label>
      <RoomPicker id={`${id}-room`} name="room" defaultValue={visitSnapshot.room || ''} />
      <p>Mỗi tài khoản bệnh nhân chỉ tiếp nhận lần đầu một lần và gắn với bác sĩ đang đăng nhập tại phòng khám cùng chi nhánh.</p>
      <button type="submit">Xác nhận tiếp nhận lần đầu</button>
    </fieldset><MutationStatus mutation={mutation} readback={readback} />
    <button className="secondary" type="button" onClick={reset} disabled={mutation.pending || mutation.requiresReadback}>Tra cứu lại thông tin</button>
  </form>
}
