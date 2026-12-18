import { useState } from 'react'
import { DataTable, FieldDetails, RemoteTable } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { useSession } from '../auth/context.js'
import { formatTreatmentStepLabel } from '../../shared/ui/clinical-labels.js'
import { labFields, medicationColumns, prescriptionFields } from './clinical-details.js'

export function PrescriptionCancelAction({ recordPath, item, onCancelled = null, recovery = null }) {
  const rxId = String(item?.ma_don_thuoc ?? '')
  const visitId = String(item?.ma_phien_kham ?? '')
  const [confirming, setConfirming] = useState(false)
  const actionPath = `${recordPath}/visits/${encodeURIComponent(visitId)}/prescriptions/${encodeURIComponent(rxId)}/cancel`
  const mutation = useMutation(actionPath, 'PATCH', () => {
    setConfirming(false)
    return onCancelled?.()
  }, {
    recovery,
    kind: 'update',
    validateResponse: (res) => Boolean(res && String(res.prescription_id) === rxId && res.status === 'HUY'),
  })
  const readback = {
    path: `${recordPath}/prescriptions`,
    paginated: true,
    mode: 'terminal',
    idField: 'ma_don_thuoc',
    columns: [['ma_don_thuoc', 'Mã đơn'], ['ma_phien_kham', 'Mã phiên'], ['ngay_ke_don', 'Ngày kê'], ['trang_thai_don', 'Trạng thái']],
    findTarget: (data) => data?.items?.find((row) => String(row.ma_don_thuoc) === rxId && row.trang_thai_don === 'HUY') || null,
    apply: () => onCancelled?.(),
  }
  return <div className="prescription-cancel">
    <p><small>Chỉ bác sĩ phụ trách đúng phiên khám mới được hủy đơn đang điều trị trên hồ sơ còn đang theo dõi. Đơn sau khi hủy sẽ chuyển sang trạng thái Đã hủy.</small></p>
    {confirming ? (
      <div role="status" className="confirm-inline-box">
        <span>Xác nhận hủy đơn thuốc #{rxId}? Thao tác này không thể hoàn tác.</span>
        <div className="confirm-actions-row">
          <button
            type="button"
            className="danger"
            disabled={mutation.pending || mutation.requiresReadback}
            onClick={() => mutation.save({})}
          >
            {mutation.pending ? 'Đang hủy đơn…' : `Xác nhận hủy đơn #${rxId}`}
          </button>
          <button type="button" className="secondary" disabled={mutation.pending} onClick={() => setConfirming(false)}>Không hủy</button>
        </div>
      </div>
    ) : (
      <button
        type="button"
        className="secondary"
        disabled={mutation.pending || mutation.requiresReadback}
        onClick={() => setConfirming(true)}
      >
        {mutation.pending ? 'Đang hủy đơn…' : `Hủy đơn thuốc #${rxId}`}
      </button>
    )}
    <MutationStatus mutation={mutation} reload={onCancelled} readback={readback} />
  </div>
}

export function PrescriptionDetails({ item, recordPath = '', canCancel = false, onCancelled = null, recovery = null }) {
  const { session } = useSession()
  const sameDoctor = !item?.ma_bac_si || !session?.user?.staff_id || String(item.ma_bac_si) === String(session.user.staff_id)
  const cancellable = Boolean(canCancel && sameDoctor && recordPath && item?.ma_don_thuoc && item?.ma_phien_kham && item?.trang_thai_don === 'DANG_DIEU_TRI')
  return <div className="clinical-detail">
    <FieldDetails record={item} fields={prescriptionFields} />
    {cancellable && (
      <PrescriptionCancelAction
        recordPath={recordPath}
        item={item}
        onCancelled={onCancelled}
        recovery={recovery?.forKey ? recovery.forKey(`rx-cancel:${item.ma_don_thuoc}`) : null}
      />
    )}
    <h3>Thuốc trong đơn {item.ma_don_thuoc}</h3>
    {Array.isArray(item.items) && item.items.some((m) => m?.ma_ke_hoach_dieu_tri) && (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.45rem' }}>
        {[...new Set(item.items.map((m) => m?.ma_ke_hoach_dieu_tri).filter(Boolean))].map((code) => (
          <span key={code} className="emr-metric-pill emr-metric-pill--info">
            {formatTreatmentStepLabel(code)}
          </span>
        ))}
      </div>
    )}
    {!Array.isArray(item.items) ? <p role="alert">Phản hồi thiếu danh sách thuốc của đơn.</p>
      : item.items.length === 0 ? <p>Đơn chưa có chi tiết thuốc.</p>
        : <DataTable items={item.items} columns={medicationColumns} idField="ma_chi_tiet_don_thuoc" title={`Thuốc trong đơn ${item.ma_don_thuoc}`} />}
    {Array.isArray(item.stop_instructions) && <><h3>Chỉ dẫn ngừng thuốc đã kê</h3><DataTable items={item.stop_instructions}
      idField="ma_chi_dan_ngung" title="Chỉ dẫn ngừng thuốc" columns={[
        ['thuoc_can_ngung', 'Thuốc cần ngừng'], ['ngung_tu_ngay', 'Ngừng từ ngày'], ['thoi_gian_ngung_ngay', 'Thời gian ngừng (ngày)'],
        ['muc_dich', 'Mục đích'], ['muc_dich_khac_ghi_ro', 'Mục đích khác'],
      ]} /></>}
  </div>
}

export function LabDetails({ item }) {
  const knownType = ['CAP', 'MAN'].includes(item.loai_ket_qua_can_lam_sang)
  return <div className="clinical-detail">
    <FieldDetails record={item} fields={labFields(item.loai_ket_qua_can_lam_sang)} />
    {!knownType && <p role="alert">Loại kết quả chưa được hỗ trợ để hiển thị chi tiết.</p>}
    {knownType && !item.chi_tiet && <p>Chưa có chi tiết kết quả {item.loai_ket_qua_can_lam_sang === 'CAP' ? 'cấp' : 'mạn'}.</p>}
  </div>
}

export function Prescriptions({ recordPath, refreshKey = 0, canCancel = false, recovery = null, onCancelled = null }) {
  const [localRev, setLocalRev] = useState(0)
  return <RemoteTable title="Đơn thuốc" path={`${recordPath}/prescriptions`} refreshKey={refreshKey + localRev} idField="ma_don_thuoc" columns={[
    ['ma_don_thuoc', 'Mã đơn'], ['ma_phien_kham', 'Mã phiên'], ['ngay_ke_don', 'Ngày kê'], ['trang_thai_don', 'Trạng thái'],
  ]} renderDetails={(item) => <PrescriptionDetails
    item={item}
    recordPath={recordPath}
    canCancel={canCancel}
    onCancelled={() => { setLocalRev((v) => v + 1); return onCancelled?.() }}
    recovery={recovery}
  />} />
}

export function LabResults({ recordPath, refreshKey = 0 }) {
  return <RemoteTable title="Kết quả cận lâm sàng" path={`${recordPath}/labs`} refreshKey={refreshKey} idField="ma_ket_qua_can_lam_sang" columns={[
    ['ma_ket_qua_can_lam_sang', 'Mã kết quả'], ['ma_phien_kham', 'Mã phiên'], ['loai_ket_qua_can_lam_sang', 'Loại'],
    ['wbc', 'WBC (G/L)'], ['crp', 'CRP (mg/L)'], ['ige_toan_phan', 'IgE toàn phần (IU/mL)'], ['thoi_diem_thuc_hien', 'Thời điểm thực hiện'],
  ]} renderDetails={(item) => <LabDetails item={item} />} />
}
