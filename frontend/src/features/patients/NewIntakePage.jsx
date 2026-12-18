import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '../../shared/use-mutation.js'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { RoomPicker } from '../../shared/ui/CatalogPickers.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { ClassificationAssistant } from '../forms/ClassificationAssistant.jsx'
import { useSession } from '../auth/context.js'
import { hasAllAllowedActions, isAdminRole, isDoctorRole, isNurseRole } from '../auth/session.js'
import { todayInVietnam } from '../patient-portal/portal.js'
import { intakePayload } from './intake-payload.js'

export function NewIntakePage() {
  const { session } = useSession()
  const navigate = useNavigate()
  const [suggestedType, setSuggestedType] = useState('')
  const [manualType, setManualType] = useState(null)
  const recovery = useMutationRecovery('new-intake').forKey('create')
  const mutation = useMutation('/intakes', 'POST', (data) => {
    navigate(isDoctorRole(session?.user) ? `/emr/${encodeURIComponent(data.record_id)}` : `/medical-records/${encodeURIComponent(data.record_id)}`)
  }, {
    recovery,
    kind: 'create',
    validateResponse: (data) => typeof data?.record_id === 'string' && /^[1-9]\d*$/.test(data.record_id),
  })
  const user = session?.user
  const lacksExplicitAction = Array.isArray(user?.allowed_actions) && !hasAllAllowedActions(user, ['patients.write', 'records.write'])
  if (isAdminRole(user) || isNurseRole(user) || lacksExplicitAction) {
    return (
      <section>
        <Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link>
        <h1>Tiếp nhận bệnh nhân mới</h1>
        <p role="alert">Chức năng mở hồ sơ bệnh án mới và phân công trực tiếp bác sĩ điều trị chỉ dành cho vai trò Bác sĩ.</p>
      </section>
    )
  }
  const { pending, error } = mutation
  const snapshot = recovery.context || {}
  const selectedType = manualType ?? (suggestedType || snapshot.loai_benh_an || '')
  function submit(event) {
    event.preventDefault()
    const raw = Object.fromEntries(new FormData(event.currentTarget))
    mutation.save(intakePayload(raw), raw)
  }
  const readback = {
    path: '/patients',
    paginated: true,
    mode: 'create',
    requireSelection: true,
    idField: 'ma_benh_nhan',
    columns: [['ma_benh_nhan', 'Mã bệnh nhân'], ['ho_ten', 'Họ tên'], ['so_dien_thoai', 'Số điện thoại'], ['ngay_sinh', 'Ngày sinh']],
  }
  return <section><Link className="page-back-link" to="/patients">← Danh sách bệnh nhân</Link><h1>Tiếp nhận bệnh nhân mới</h1>
    <ClassificationAssistant onSuggested={(res) => { if (res?.suggested_type) { setSuggestedType(res.suggested_type); setManualType(res.suggested_type) } }} />
    <form key={recovery.generation} onSubmit={submit} className="intake-form" aria-busy={pending} aria-describedby={error ? 'intake-error' : undefined}>
      <fieldset disabled={pending || mutation.requiresReadback}><legend>Bệnh nhân mới và hồ sơ đầu</legend>
        <label htmlFor="ho-ten">Họ và tên<input id="ho-ten" name="ho_ten" required maxLength={150} autoComplete="off" defaultValue={snapshot.ho_ten || ''} /></label>
        <label htmlFor="so-dien-thoai">Số điện thoại (10 chữ số)<input id="so-dien-thoai" name="so_dien_thoai" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} required autoComplete="off" defaultValue={snapshot.so_dien_thoai || ''} /></label>
        <label htmlFor="ngay-sinh">Ngày sinh (không bắt buộc)<input id="ngay-sinh" name="ngay_sinh" type="date" defaultValue={snapshot.ngay_sinh || ''} /></label>
        <label htmlFor="gioi-tinh">Giới tính (không bắt buộc)<select id="gioi-tinh" name="gioi_tinh" defaultValue={snapshot.gioi_tinh || ''}><option value="">Chưa nhập</option><option value="Nam">Nam</option><option value="Nu">Nữ</option></select></label>
        <label htmlFor="loai-benh-an">Loại bệnh án<select id="loai-benh-an" name="loai_benh_an" required value={selectedType} onChange={(e) => setManualType(e.target.value)}><option value="" disabled>Chọn loại bệnh án</option><option value="CAP">Mề đay cấp</option><option value="MAN">Mề đay mạn</option></select></label>
        <label htmlFor="ngay-kham">Ngày khám<input id="ngay-kham" name="ngay_kham" type="date" required defaultValue={snapshot.ngay_kham || todayInVietnam()} /></label>
        <RoomPicker id="ma-phong-kham" name="ma_phong_kham" defaultValue={snapshot.ma_phong_kham || ''} />
        <button type="submit" disabled={pending}>{pending ? 'Đang tiếp nhận…' : 'Tạo hồ sơ nháp và phiên khám'}</button></fieldset>
      <div id="intake-error"><MutationStatus mutation={mutation} readback={readback} /></div>
    </form>
  </section>
}
