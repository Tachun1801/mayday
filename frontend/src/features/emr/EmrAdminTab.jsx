import { useId } from 'react'
import { editorFields } from '../medical-records/editor-fields.js'
import { formatEnumDisplay } from '../../shared/ui/clinical-labels.js'
import { EmrCard } from './EmrControls.jsx'

export function EmrAdminTab({
  draft,
  canEditPatient = false,
  canEditRecord = false,
  todayDate = new Date().toISOString().slice(0, 10),
  onChange,
}) {
  const uid = useId()
  const person = draft?.patient?.person || {}
  const pat = draft?.patient?.patient || {}
  const recCommon = draft?.record?.common || {}

  function setPerson(field, value) {
    onChange((prev) => ({
      ...prev,
      patient: { ...prev.patient, person: { ...prev.patient.person, [field]: value } },
    }))
  }

  function setPatient(field, value) {
    onChange((prev) => ({
      ...prev,
      patient: { ...prev.patient, patient: { ...prev.patient.patient, [field]: value } },
    }))
  }

  function setRecordCommon(field, value) {
    onChange((prev) => ({
      ...prev,
      record: { ...prev.record, common: { ...prev.record.common, [field]: value } },
    }))
  }

  const bhytExpiry = String(pat.bhyt_gia_tri_den || '').trim()
  const bhytExpired = Boolean(bhytExpiry && bhytExpiry < todayDate)

  return (
    <div>
      <EmrCard
        number="A1"
        title="Hành chính & Bảo hiểm y tế"
        subtitle={!canEditPatient ? 'Chế độ chỉ xem thông tin hành chính' : null}
      >

        <fieldset disabled={!canEditPatient} className="emr-fieldset-plain">
          <div className="emr-grid-3">
            <label htmlFor={`${uid}-ho_ten`} className="emr-field">
              <span className="emr-field__label">Họ và tên</span>
              <input id={`${uid}-ho_ten`} disabled={!canEditPatient} value={person.ho_ten || ''} onChange={(e) => setPerson('ho_ten', e.target.value)} maxLength={150} />
            </label>
            <label htmlFor={`${uid}-ngay_sinh`} className="emr-field">
              <span className="emr-field__label">Ngày sinh</span>
              <input id={`${uid}-ngay_sinh`} type="date" disabled={!canEditPatient} value={person.ngay_sinh || ''} onChange={(e) => setPerson('ngay_sinh', e.target.value)} />
            </label>
            <label htmlFor={`${uid}-gioi_tinh`} className="emr-field">
              <span className="emr-field__label">Giới tính</span>
              <select id={`${uid}-gioi_tinh`} disabled={!canEditPatient} value={person.gioi_tinh || ''} onChange={(e) => setPerson('gioi_tinh', e.target.value)}>
                <option value="">-- Chọn --</option>
                {editorFields.nguoi.gioi_tinh.options.map((opt) => (
                  <option key={opt} value={opt}>{formatEnumDisplay('gioi_tinh', opt)}</option>
                ))}
              </select>
            </label>

            <label htmlFor={`${uid}-sdt`} className="emr-field">
              <span className="emr-field__label">Số điện thoại</span>
              <input id={`${uid}-sdt`} disabled={!canEditPatient} value={person.so_dien_thoai || ''} onChange={(e) => setPerson('so_dien_thoai', e.target.value)} maxLength={10} />
            </label>
            <label htmlFor={`${uid}-nghe`} className="emr-field">
              <span className="emr-field__label">Nghề nghiệp</span>
              <select id={`${uid}-nghe`} disabled={!canEditPatient} value={pat.nghe_nghiep || ''} onChange={(e) => setPatient('nghe_nghiep', e.target.value)}>
                <option value="">-- Chọn nghề nghiệp --</option>
                {editorFields.benhnhan.nghe_nghiep.options.map((opt) => (
                  <option key={opt} value={opt}>{formatEnumDisplay('nghe_nghiep', opt)}</option>
                ))}
              </select>
            </label>
            <label htmlFor={`${uid}-dantoc`} className="emr-field">
              <span className="emr-field__label">Dân tộc</span>
              <input id={`${uid}-dantoc`} disabled={!canEditPatient} value={pat.dan_toc || ''} onChange={(e) => setPatient('dan_toc', e.target.value)} maxLength={50} placeholder="VD: Kinh" />
            </label>

            <label htmlFor={`${uid}-his`} className="emr-field">
              <span className="emr-field__label">Mã bệnh nhân HIS</span>
              <input id={`${uid}-his`} disabled={!canEditPatient} value={pat.ma_his || ''} onChange={(e) => setPatient('ma_his', e.target.value)} maxLength={50} />
            </label>
            <label htmlFor={`${uid}-bhyt`} className="emr-field">
              <span className="emr-field__label">Số thẻ BHYT</span>
              <input id={`${uid}-bhyt`} disabled={!canEditPatient} value={pat.bhyt_so_the || ''} onChange={(e) => setPatient('bhyt_so_the', e.target.value)} maxLength={30} />
            </label>
            <label htmlFor={`${uid}-bhyt-exp`} className="emr-field">
              <span className="emr-field__label">
                Hạn thẻ BHYT
                {bhytExpiry && (
                  <span className={`emr-lab-flag ${bhytExpired ? 'emr-lab-flag--hi' : 'emr-lab-flag--lo'}`}>
                    {bhytExpired ? 'Hết hạn' : 'Còn hạn'}
                  </span>
                )}
              </span>
              <input id={`${uid}-bhyt-exp`} type="date" disabled={!canEditPatient} value={pat.bhyt_gia_tri_den || ''} onChange={(e) => setPatient('bhyt_gia_tri_den', e.target.value)} />
            </label>

            <label htmlFor={`${uid}-tinh`} className="emr-field">
              <span className="emr-field__label">Tỉnh / Thành phố</span>
              <input id={`${uid}-tinh`} disabled={!canEditPatient} value={person.dia_chi_tinh_tp || ''} onChange={(e) => setPerson('dia_chi_tinh_tp', e.target.value)} maxLength={100} />
            </label>
            <label htmlFor={`${uid}-xa`} className="emr-field">
              <span className="emr-field__label">Xã / Phường</span>
              <input id={`${uid}-xa`} disabled={!canEditPatient} value={person.dia_chi_xa_phuong || ''} onChange={(e) => setPerson('dia_chi_xa_phuong', e.target.value)} maxLength={100} />
            </label>
            <label htmlFor={`${uid}-sonha`} className="emr-field">
              <span className="emr-field__label">Số nhà / Thôn / Phố</span>
              <input id={`${uid}-sonha`} disabled={!canEditPatient} value={person.dia_chi_so_nha_thon_pho || ''} onChange={(e) => setPerson('dia_chi_so_nha_thon_pho', e.target.value)} maxLength={255} />
            </label>

            <label htmlFor={`${uid}-nk-ten`} className="emr-field emr-field--span-2">
              <span className="emr-field__label">Họ tên &amp; địa chỉ người nhà khi cần báo tin</span>
              <input id={`${uid}-nk-ten`} disabled={!canEditPatient} value={pat.nguoi_nha_ho_ten_dia_chi || ''} onChange={(e) => setPatient('nguoi_nha_ho_ten_dia_chi', e.target.value)} />
            </label>
            <label htmlFor={`${uid}-nk-sdt`} className="emr-field">
              <span className="emr-field__label">Điện thoại người nhà</span>
              <input id={`${uid}-nk-sdt`} disabled={!canEditPatient} value={pat.nguoi_nha_so_dien_thoai || ''} onChange={(e) => setPatient('nguoi_nha_so_dien_thoai', e.target.value)} maxLength={10} />
            </label>
          </div>
        </fieldset>
      </EmrCard>

      <EmrCard
        number="A2"
        title="Quản lý đợt điều trị ngoại trú"
        subtitle={!canEditRecord ? 'Chế độ chỉ xem đợt điều trị ngoại trú' : null}
      >
        <fieldset disabled={!canEditRecord} className="emr-fieldset-plain">
          <div className="emr-grid-3">
            <label htmlFor={`${uid}-ngay-bd`} className="emr-field">
              <span className="emr-field__label">Ngày bắt đầu ngoại trú</span>
              <input id={`${uid}-ngay-bd`} type="date" disabled={!canEditRecord} value={recCommon.ngay_bat_dau_dieu_tri_ngoai_tru || ''} onChange={(e) => setRecordCommon('ngay_bat_dau_dieu_tri_ngoai_tru', e.target.value)} />
            </label>
            <label htmlFor={`${uid}-ngay-kt`} className="emr-field">
              <span className="emr-field__label">Ngày kết thúc ngoại trú</span>
              <input id={`${uid}-ngay-kt`} type="date" disabled={!canEditRecord} value={recCommon.ngay_ket_thuc_dieu_tri_ngoai_tru || ''} onChange={(e) => setRecordCommon('ngay_ket_thuc_dieu_tri_ngoai_tru', e.target.value)} />
            </label>
            <label htmlFor={`${uid}-kq-bh`} className="emr-field">
              <span className="emr-field__label">Kết quả điều trị bảo hiểm</span>
              <select id={`${uid}-kq-bh`} disabled={!canEditRecord} value={recCommon.ket_qua_dieu_tri_bao_hiem || ''} onChange={(e) => setRecordCommon('ket_qua_dieu_tri_bao_hiem', e.target.value)}>
                <option value="">-- Chưa tổng kết --</option>
                {editorFields.hosobenhan.ket_qua_dieu_tri_bao_hiem.options.map((opt) => (
                  <option key={opt} value={opt}>{formatEnumDisplay('ket_qua_dieu_tri_bao_hiem', opt)}</option>
                ))}
              </select>
            </label>
            <label htmlFor={`${uid}-cd-tt`} className="emr-field">
              <span className="emr-field__label">Chẩn đoán nơi giới thiệu / tuyến trước</span>
              <textarea id={`${uid}-cd-tt`} rows={2} disabled={!canEditRecord} value={recCommon.chan_doan_tuyen_truoc || ''} onChange={(e) => setRecordCommon('chan_doan_tuyen_truoc', e.target.value)} />
            </label>
            <label htmlFor={`${uid}-cd-bd`} className="emr-field emr-field--span-2">
              <span className="emr-field__label">Chẩn đoán ban đầu tại phòng khám</span>
              <textarea id={`${uid}-cd-bd`} rows={2} disabled={!canEditRecord} value={recCommon.chan_doan_ban_dau_phong_kham || ''} onChange={(e) => setRecordCommon('chan_doan_ban_dau_phong_kham', e.target.value)} />
            </label>
          </div>
        </fieldset>
      </EmrCard>
    </div>
  )
}
