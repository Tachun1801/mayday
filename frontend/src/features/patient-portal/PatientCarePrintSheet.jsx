import {
  formatEnumDisplay,
  formatTreatmentStepLabel,
  summarizeAcuteDiagnosis,
  summarizeCinduSubtypes,
} from '../../shared/ui/clinical-labels.js'
import { formatFirstExam } from '../../shared/ui/format-value.js'

function formatStopPurpose(stop) {
  if (!stop || typeof stop !== 'object') return 'Chuẩn bị tái khám / nghiệm pháp'
  if (stop.muc_dich === 'Khac') {
    return stop.muc_dich_khac_ghi_ro || 'Khác'
  }
  if (stop.muc_dich) {
    return formatEnumDisplay(null, stop.muc_dich)
  }
  return stop.ly_do_ngung || stop.ghi_chu || 'Chuẩn bị tái khám / nghiệm pháp'
}

export function PatientCarePrintSheet({
  record,
  patientName = '',
  patientPhone = '',
  patientBirthDate = '',
  visits = [],
  prescriptions = [],
  preview = false,
}) {
  const safeVisits = Array.isArray(visits) ? visits : []
  const safePrescriptions = Array.isArray(prescriptions) ? prescriptions : []
  const activePrescriptions = safePrescriptions.filter((rx) => rx && rx.trang_thai_don !== 'HUY')
  const latestVisit = safeVisits.reduce((best, item) => {
    if (!item) return best
    if (!best) return item
    const nextNum = Number(item.lan_kham_thu || 0)
    const bestNum = Number(best.lan_kham_thu || 0)
    return nextNum >= bestNum ? item : best
  }, null)

  const allStopInstructions = activePrescriptions.flatMap((rx) =>
    (Array.isArray(rx.stop_instructions) ? rx.stop_instructions : []).map((stop) => ({
      ...stop,
      rx_id: rx.ma_don_thuoc,
    })),
  )

  let patientDiagnosisSummary = String(record?.chan_doan_ban_dau_phong_kham || '').trim()
  if (record?.loai_benh_an === 'MAN') {
    const mainDx = record?.chi_tiet?.chan_doan_chinh
      ? formatEnumDisplay(null, record.chi_tiet.chan_doan_chinh)
      : ''
    const cinduSubs = ['CIndU', 'CSU + CIndU'].includes(record?.chi_tiet?.chan_doan_chinh)
      ? summarizeCinduSubtypes(record?.chi_tiet)
      : []
    patientDiagnosisSummary = [mainDx, cinduSubs.length ? `(${cinduSubs.join(', ')})` : '']
      .filter(Boolean)
      .join(' ') || patientDiagnosisSummary
  } else if (record?.loai_benh_an === 'CAP') {
    patientDiagnosisSummary = summarizeAcuteDiagnosis(record?.chi_tiet, patientDiagnosisSummary)
  }
  if (!patientDiagnosisSummary) {
    patientDiagnosisSummary = 'Theo hồ sơ bác sĩ điều trị'
  }

  return (
    <article
      className={preview ? 'emr-print-sheet emr-print-sheet--preview patient-care-print-sheet' : 'emr-print-sheet patient-care-print-sheet'}
      aria-label="Phiếu hướng dẫn điều trị ngoại trú và lịch ngừng thuốc in A4"
    >
      <div className="emr-print-header">
        <div>
          <strong>PHÒNG KHÁM CHUYÊN KHOA DỊ ỨNG – MIỄN DỊCH DRMAYDAY</strong>
          <div>Cổng chăm sóc bệnh nhân ngoại trú</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div>Mã hồ sơ: <strong>#{record?.ma_ho_so || '—'}</strong></div>
          <div>Mã bệnh nhân: #{record?.ma_benh_nhan || '—'}</div>
          <div>Phân loại: {formatEnumDisplay('loai_benh_an', record?.loai_benh_an)}</div>
        </div>
      </div>

      <h2 className="emr-print-title">PHIẾU HƯỚNG DẪN ĐIỀU TRỊ &amp; LỊCH NGỪNG THUỐC</h2>

      <section className="emr-print-section">
        <h3>I. THÔNG TIN NGƯỜI BỆNH</h3>
        <div className="emr-print-grid">
          <div><strong>Họ và tên:</strong> {patientName || '—'}</div>
          <div><strong>Ngày sinh:</strong> {patientBirthDate || '—'}</div>
          <div><strong>Số điện thoại:</strong> {patientPhone || '—'}</div>
          <div><strong>Khám lần đầu:</strong> <span>{formatFirstExam(record?.thoi_diem_kham_lan_dau, record?.ngay_kham_lan_dau)}</span></div>
          <div>
            <strong>Đợt điều trị ngoại trú:</strong>{' '}
            {record?.ngay_bat_dau_dieu_tri_ngoai_tru || '—'}
            {record?.ngay_ket_thuc_dieu_tri_ngoai_tru ? ` → ${record.ngay_ket_thuc_dieu_tri_ngoai_tru}` : ''}
          </div>
          <div><strong>Chẩn đoán ghi nhận:</strong> {patientDiagnosisSummary}</div>
        </div>
      </section>

      <section className="emr-print-section">
        <h3>II. ĐƠN THUỐC NGOẠI TRÚ ĐANG HIỆU LỰC</h3>
        {activePrescriptions.length === 0 ? (
          <div>Hiện chưa có đơn thuốc ngoại trú đang hiệu lực trên hồ sơ này.</div>
        ) : (
          activePrescriptions.map((rx, rxIdx) => (
            <div key={rx.ma_don_thuoc || rxIdx} style={{ marginBottom: '8pt' }}>
              <div>
                <strong>Đơn thuốc #{rx.ma_don_thuoc || rxIdx + 1}</strong>
                {rx.ngay_ke_don ? ` · Ngày kê: ${rx.ngay_ke_don}` : ''}
              </div>
              {Array.isArray(rx.items) && rx.items.length > 0 && (
                <table className="emr-print-table">
                  <thead>
                    <tr>
                      <th>STT</th>
                      <th>Tên thuốc</th>
                      <th>Liều dùng &amp; Cách dùng</th>
                      <th>Thời gian</th>
                      <th>Bậc điều trị</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rx.items.map((item, idx) => (
                      <tr key={item.ma_chi_tiet_don_thuoc || idx}>
                        <td>{idx + 1}</td>
                        <td>{item.ten_thuoc || item.ten_thuoc_bo_sung || item.ma_thuoc || '—'}</td>
                        <td>{item.lieu_dung || '—'}</td>
                        <td>{item.thoi_gian_dung || '—'}</td>
                        <td>{item.ma_ke_hoach_dieu_tri ? formatTreatmentStepLabel(item.ma_ke_hoach_dieu_tri) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))
        )}
      </section>

      <section className="emr-print-section">
        <h3>III. LƯU Ý QUAN TRỌNG: LỊCH NGỪNG THUỐC TRƯỚC XÉT NGHIỆM / TÁI KHÁM</h3>
        {allStopInstructions.length === 0 ? (
          <div>Chưa có yêu cầu ngừng thuốc đặc biệt trước buổi tái khám tiếp theo.</div>
        ) : (
          <table className="emr-print-table">
            <thead>
              <tr>
                <th>Thuốc cần tạm ngừng</th>
                <th>Thời gian ngừng trước</th>
                <th>Ngừng từ ngày</th>
                <th>Ghi chú / Lý do</th>
              </tr>
            </thead>
            <tbody>
              {allStopInstructions.map((stop, idx) => (
                <tr key={stop.ma_chi_dan_ngung || stop.ma_chi_dan_ngung_thuoc || `${stop.rx_id}-${idx}`}>
                  <td><strong>{stop.thuoc_can_ngung || '—'}</strong></td>
                  <td>{stop.thoi_gian_ngung_ngay != null ? `Ngừng trước ${stop.thoi_gian_ngung_ngay} ngày` : 'Theo dặn dò bác sĩ'}</td>
                  <td>{stop.ngung_tu_ngay || '—'}</td>
                  <td>{formatStopPurpose(stop)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="emr-print-section">
        <h3>IV. LỊCH HẸN TÁI KHÁM &amp; LỜI DẶN CỦA BÁC SĨ</h3>
        <div>
          <strong>Ngày hẹn tái khám gần nhất:</strong>{' '}
          {latestVisit?.ngay_hen_tai_kham || 'Theo thông báo của cơ sở y tế'}
        </div>
        {latestVisit?.dan_do && (
          <div style={{ marginTop: '4pt' }}>
            <strong>Lời dặn bác sĩ:</strong> {latestVisit.dan_do}
          </div>
        )}
        {record?.loai_benh_an === 'MAN' && (
          <div style={{ marginTop: '4pt' }}>
            <strong>Theo dõi tại nhà:</strong> Duy trì chấm điểm nhật ký UAS7 hằng ngày trên cổng bệnh nhân DrMayDay trước ngày tái khám.
          </div>
        )}
      </section>
    </article>
  )
}
