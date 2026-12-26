import {
  formatEnumDisplay,
  interpretAect,
  interpretCuQ2ol,
  interpretDlqi,
  interpretUct,
  summarizeAcuteDiagnosis,
  summarizeCinduSubtypes,
} from '../../shared/ui/clinical-labels.js'
import { formatFirstExam } from '../../shared/ui/format-value.js'
import { computeLiveAcuteRatios, computePrimaryUasSummary } from './emr-state.js'

function hasVal(v) {
  return v !== null && v !== undefined && String(v).trim() !== ''
}

export function EmrPrintSheet({ draft, snapshot = null, doctorName = '', preview = false }) {
  const person = draft?.patient?.person || {}
  const pat = draft?.patient?.patient || {}
  const rec = draft?.record || {}
  const visit = draft?.visit || {}
  const vitals = draft?.vitals || {}
  const uas = rec.type === 'MAN' ? computePrimaryUasSummary(draft?.uasAssessment) : null
  const uct = hasVal(draft?.proms?.uct_diem) ? Number(draft.proms.uct_diem) : null
  const aect = hasVal(draft?.proms?.aect_diem) ? Number(draft.proms.aect_diem) : null
  const dlqi = hasVal(draft?.proms?.dlqi_diem) ? Number(draft.proms.dlqi_diem) : null
  const cuqRaw = hasVal(draft?.proms?.cu_q2ol_diem) ? String(draft.proms.cu_q2ol_diem).trim() : null
  const cuqNum = cuqRaw !== null ? Number(cuqRaw) : null

  const promParts = []
  if (Number.isFinite(uct)) promParts.push(`UCT ${uct}/16 (${interpretUct(uct)?.text || ''})`)
  if (Number.isFinite(aect)) promParts.push(`AECT ${aect}/16${interpretAect(aect)?.text ? ` (${interpretAect(aect).text})` : ''}`)
  if (Number.isFinite(dlqi)) promParts.push(`DLQI ${dlqi}/30 (${interpretDlqi(dlqi)?.text || ''})`)
  if (cuqRaw !== null) promParts.push(`CU-Q2oL ${cuqRaw}${Number.isFinite(cuqNum) && interpretCuQ2ol(cuqNum)?.text ? ` (${interpretCuQ2ol(cuqNum).text})` : ''}`)

  const labRes = draft?.labResult?.result || {}
  const labDet = draft?.labResult?.detail || {}
  const labItems = []
  if (rec.type !== 'TUY_CHINH') {
    if (hasVal(labRes.wbc)) labItems.push(`WBC: ${labRes.wbc} G/L`)
    if (hasVal(labRes.crp)) labItems.push(`CRP: ${labRes.crp} mg/L`)
    if (hasVal(labRes.ige_toan_phan)) labItems.push(`IgE toàn phần: ${labRes.ige_toan_phan} IU/mL`)
    if (rec.type === 'CAP') {
      if (hasVal(labDet.neu)) labItems.push(`NEU: ${labDet.neu} G/L`)
      if (hasVal(labDet.lym)) labItems.push(`LYM: ${labDet.lym} G/L`)
      if (hasVal(labDet.plt)) labItems.push(`PLT: ${labDet.plt} G/L`)
      const ratios = computeLiveAcuteRatios(labDet, draft?.labResult?.readonlyComputed)
      if (ratios.nlr != null) labItems.push(`NLR: ${ratios.nlr}`)
      if (ratios.plr != null) labItems.push(`PLR: ${ratios.plr}`)
    } else if (rec.type === 'MAN') {
      if (hasVal(labDet.eo)) labItems.push(`EO: ${labDet.eo} G/L`)
      if (hasVal(labDet.ba_bach_cau)) labItems.push(`BA: ${labDet.ba_bach_cau} G/L`)
      if (hasVal(labDet.anti_tpo)) labItems.push(`Anti-TPO: ${labDet.anti_tpo} IU/mL`)
      if (hasVal(labDet.tsh)) labItems.push(`TSH: ${labDet.tsh} mIU/L`)
      if (hasVal(labDet.test_huyet_thanh_tu_than) && labDet.test_huyet_thanh_tu_than !== 'Chua lam') {
        const diam = hasVal(labDet.asst_duong_kinh_mm) ? ` (${labDet.asst_duong_kinh_mm} mm)` : ''
        labItems.push(`ASST: ${formatEnumDisplay(null, labDet.test_huyet_thanh_tu_than)}${diam}`)
      }
      if (hasVal(labDet.bat_ket_qua) && labDet.bat_ket_qua !== 'Chua lam') {
        labItems.push(`BAT: ${formatEnumDisplay(null, labDet.bat_ket_qua)}`)
      }
    }
  }

  const provCatalog = Array.isArray(snapshot?.provocation_catalog) ? snapshot.provocation_catalog : []
  const provItems = rec.type === 'MAN' && Array.isArray(draft?.provocation?.items) ? draft.provocation.items : []

  const activePrescriptions = Array.isArray(snapshot?.prescriptions)
    ? snapshot.prescriptions.filter((rx) => rx.trang_thai_don !== 'HUY')
    : []
  const customTemplate = snapshot?.active_template_structure || snapshot?.forms?.initial_template || null
  const formRows = Array.isArray(snapshot?.forms?.items)
    ? snapshot.forms.items
    : (Array.isArray(snapshot?.forms?.answers) ? snapshot.forms.answers : [])
  const customAnswerForm = formRows.length > 0
    ? formRows.find((f) => f?.type === 'BENH_AN' || f?.loai_mau === 'BENH_AN') || formRows[0]
    : null
  const customAnswers = (draft?.formAnswers?.answers && Object.keys(draft.formAnswers.answers).length > 0)
    ? draft.formAnswers.answers
    : (customAnswerForm?.answers || {})
  const customAnswerRows = (() => {
    if (rec.type !== 'TUY_CHINH' || !customAnswers || typeof customAnswers !== 'object') return []
    const rows = []
    const seenCodes = new Set()
    const qLabelMap = customAnswerForm?.question_labels || {}
    const optLabelMap = customAnswerForm?.option_labels || {}
    const formatAnswerValue = (code, val) => {
      const optMap = optLabelMap[code]
      const mapOne = (v) => {
        if (optMap && Object.hasOwn(optMap, String(v))) return optMap[String(v)]
        if (typeof v === 'boolean') return v ? 'Có' : 'Không'
        return String(v)
      }
      return Array.isArray(val) ? val.map(mapOne).join(', ') : mapOne(val)
    }
    for (const sec of customTemplate?.phan || []) {
      for (const q of sec?.cau_hoi || []) {
        const val = customAnswers[q.ma_code]
        if (val === undefined || val === null || val === '') continue
        seenCodes.add(q.ma_code)
        rows.push({
          code: q.ma_code,
          label: q.noi_dung || qLabelMap[q.ma_code] || q.ma_code,
          value: formatAnswerValue(q.ma_code, val),
        })
      }
    }
    for (const [code, val] of Object.entries(customAnswers)) {
      if (seenCodes.has(code) || val === undefined || val === null || val === '') continue
      rows.push({
        code,
        label: qLabelMap[code] || code,
        value: formatAnswerValue(code, val),
      })
    }
    return rows
  })()

  const address = [
    person.dia_chi_so_nha_thon_pho,
    person.dia_chi_xa_phuong,
    person.dia_chi_tinh_tp,
  ].filter(Boolean).join(', ')

  const recordTitle = rec.type === 'CAP'
    ? 'PHIẾU TÓM TẮT BỆNH ÁN MỀ ĐAY CẤP TÍNH'
    : rec.type === 'TUY_CHINH'
      ? 'PHIẾU TÓM TẮT BỆNH ÁN CHUYÊN KHOA'
      : 'PHIẾU TÓM TẮT BỆNH ÁN MÀY ĐAY MẠN TÍNH'

  return (
    <article className={preview ? 'emr-print-sheet emr-print-sheet--preview' : 'emr-print-sheet'} aria-label="Bản in A4 tóm tắt bệnh án và đơn thuốc">
      <div className="emr-print-header">
        <div>
          <strong>PHÒNG KHÁM CHUYÊN KHOA DỊ ỨNG – MIỄN DỊCH DRMAYDAY</strong>
          <div>Hệ thống quản lý bệnh án ngoại trú</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div>Mã hồ sơ: <strong>#{rec.id || '—'}</strong></div>
          <div>Mã BN: #{draft?.patient?.id || '—'}{pat.ma_his ? ` · HIS: ${pat.ma_his}` : ''}</div>
          <div>Khám lần đầu: <span>{formatFirstExam(snapshot?.record?.thoi_diem_kham_lan_dau, snapshot?.record?.ngay_kham_lan_dau)}</span></div>
          {visit.ngay_kham && (
            <div>Ngày khám: {formatFirstExam(null, visit.ngay_kham)}{visit.lan_kham_thu ? ` (Lần ${visit.lan_kham_thu})` : ''}</div>
          )}
        </div>
      </div>

      <h2 className="emr-print-title">{recordTitle}</h2>

      <section className="emr-print-section">
        <h3>I. HÀNH CHÍNH BỆNH NHÂN</h3>
        <div className="emr-print-grid">
          <div><strong>Họ và tên:</strong> {person.ho_ten || '—'}</div>
          <div><strong>Ngày sinh / Giới tính:</strong> {person.ngay_sinh || '—'} · {formatEnumDisplay('gioi_tinh', person.gioi_tinh)}</div>
          <div><strong>Số điện thoại:</strong> {person.so_dien_thoai || '—'}</div>
          <div><strong>Nghề nghiệp / Dân tộc:</strong> {formatEnumDisplay('nghe_nghiep', pat.nghe_nghiep)} · {pat.dan_toc || '—'}</div>
          <div><strong>Số thẻ BHYT:</strong> {pat.bhyt_so_the || '—'}{pat.bhyt_gia_tri_den ? ` (đến ${pat.bhyt_gia_tri_den})` : ''}</div>
          <div><strong>Địa chỉ:</strong> {address || '—'}</div>
        </div>
      </section>

      <section className="emr-print-section">
        <h3>II. CHẨN ĐOÁN &amp; ĐÁNH GIÁ LÂM SÀNG</h3>
        <div className="emr-print-grid">
          {rec.type === 'MAN' && (
            <>
              <div>
                <strong>Thể bệnh chính:</strong>{' '}
                {rec.detail?.chan_doan_chinh
                  ? formatEnumDisplay('chan_doan_chinh', rec.detail.chan_doan_chinh)
                  : (String(rec.common?.chan_doan_ban_dau_phong_kham || '').trim() || '—')}
              </div>
              {['CSU', 'CSU + CIndU'].includes(rec.detail?.chan_doan_chinh) && (
                <div><strong>Phân nhóm cơ chế CSU:</strong> {formatEnumDisplay('phan_nhom_csu', rec.detail?.phan_nhom_csu)}</div>
              )}
              {(['CIndU', 'CSU + CIndU'].includes(rec.detail?.chan_doan_chinh)
                || summarizeCinduSubtypes(rec.detail).length > 0) && (
                <div>
                  <strong>Phân nhóm CIndU:</strong>{' '}
                  {summarizeCinduSubtypes(rec.detail).join(', ') || '—'}
                </div>
              )}
              <div><strong>Biểu hiện bệnh:</strong> {formatEnumDisplay('bieu_hien_qua_trinh_benh', rec.detail?.bieu_hien_qua_trinh_benh)}</div>
              {String(visit.detail?.chan_doan_tai_kham || '').trim() && (
                <div><strong>Chẩn đoán phiên khám / tái khám:</strong> {visit.detail.chan_doan_tai_kham}</div>
              )}
            </>
          )}
          {rec.type === 'CAP' && (
            <>
              <div>
                <strong>Phân loại cấp tính:</strong>{' '}
                {summarizeAcuteDiagnosis(rec.detail, rec.common?.chan_doan_ban_dau_phong_kham) || '—'}
              </div>
              {String(rec.detail?.benh_phu || '').trim() && (
                <div><strong>Bệnh kèm theo:</strong> {rec.detail.benh_phu}</div>
              )}
            </>
          )}
          <div><strong>Thời gian khởi phát:</strong> {rec.common?.thoi_gian_khoi_phat_tuan ? `${rec.common.thoi_gian_khoi_phat_tuan} tuần` : '—'}</div>
          <div>
            <strong>Sinh hiệu:</strong> Mạch {vitals.mach || '—'} l/p · HA {vitals.huyet_ap_tam_thu || '—'}/{vitals.huyet_ap_tam_truong || '—'} mmHg · Nhiệt độ {vitals.nhiet_do || '—'} °C
          </div>
          {uas && (
            <div>
              <strong>Điểm UAS7 ({uas.groupLabel}):</strong> HSS7 (Sẩn phù) {uas.hss7 ?? '—'}/21 + ISS7 (Ngứa) {uas.iss7 ?? '—'}/21 = <strong>{uas.uas7}/42</strong> ({uas.interp?.text || ''})
            </div>
          )}
          {promParts.length > 0 && (
            <div>
              <strong>Thang điểm PROMs:</strong> {promParts.join(' · ')}
            </div>
          )}
        </div>
        {labItems.length > 0 && (
          <div style={{ marginTop: '5pt' }}>
            <strong>Kết quả Cận lâm sàng:</strong> {labItems.join(' · ')}
          </div>
        )}
        {provItems.length > 0 && (
          <div style={{ marginTop: '6pt' }}>
            <strong>Nghiệm pháp kích thích (CIndU):</strong>
            {(draft?.provocation?.ngung_khang_histamine === true || draft?.provocation?.ngung_corticoid === true) && (
              <div style={{ fontSize: '9pt', marginTop: '2pt' }}>
                {draft.provocation.ngung_khang_histamine === true && (
                  <span>Đã ngừng kháng Histamine{hasVal(draft.provocation.thoi_gian_ngung_histamine) ? ` (${draft.provocation.thoi_gian_ngung_histamine} ngày)` : ''}. </span>
                )}
                {draft.provocation.ngung_corticoid === true && (
                  <span>Đã ngừng Corticoid{hasVal(draft.provocation.thoi_gian_ngung_corticoid) ? ` (${draft.provocation.thoi_gian_ngung_corticoid} ngày)` : ''}.</span>
                )}
              </div>
            )}
            <table className="emr-print-table" style={{ marginTop: '3pt' }}>
              <thead>
                <tr>
                  <th>Nghiệm pháp</th>
                  <th>Kết quả</th>
                  <th>Ngưỡng</th>
                  <th>NRS (Ngứa/Rát/Đau)</th>
                </tr>
              </thead>
              <tbody>
                {provItems.map((item, idx) => {
                  const pt = provCatalog.find((entry) => String(entry.ma_nghiem_phap ?? entry.ma_loai_nghiem_phap) === String(item.loai_nghiem_phap))
                  const name = item.can_nguyen_khac_ten || pt?.ten_nghiem_phap || `#${item.loai_nghiem_phap}`
                  const unitDisplay = hasVal(item.don_vi_do) ? formatEnumDisplay('don_vi_do', item.don_vi_do) : ''
                  const threshold = [item.nguong_gia_tri_so || item.nguong_gia_tri_chu, unitDisplay].filter(hasVal).join(' ') || '—'
                  const nrs = [item.diem_ngua_nrs, item.diem_bong_rat_nrs, item.diem_dau_nrs].map((v) => (hasVal(v) ? v : '—')).join(' / ')
                  return (
                    <tr key={`${item.loai_nghiem_phap}-${idx}`}>
                      <td>{name}</td>
                      <td>{formatEnumDisplay(null, item.ket_qua)}</td>
                      <td>{threshold}</td>
                      <td>{nrs}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {visit.common?.tom_tat_buoi_kham && (
          <div style={{ marginTop: '4pt' }}>
            <strong>Tóm tắt lâm sàng:</strong> {visit.common.tom_tat_buoi_kham}
          </div>
        )}
        {rec.type === 'TUY_CHINH' && customAnswerRows.length > 0 && (
          <div style={{ marginTop: '6pt' }}>
            <strong>Nội dung biểu mẫu chuyên khoa{customTemplate?.ten_mau ? ` (${customTemplate.ten_mau})` : ''}:</strong>
            <div className="emr-print-grid" style={{ marginTop: '4pt' }}>
              {customAnswerRows.map((row) => (
                <div key={row.code}><strong>{row.label}:</strong> {row.value}</div>
              ))}
            </div>
          </div>
        )}
      </section>

      {activePrescriptions.length > 0 && (
        <section className="emr-print-section">
          <h3>III. ĐƠN THUỐC ĐIỀU TRỊ ({activePrescriptions.length} đơn hiệu lực)</h3>
          {activePrescriptions.map((rx) => (
            <div key={rx.ma_don_thuoc} style={{ marginTop: '6pt' }}>
              <div style={{ marginBottom: '3pt' }}>
                <strong>Đơn #{rx.ma_don_thuoc}</strong> · Ngày kê {rx.ngay_ke_don || '—'}
              </div>
              {Array.isArray(rx.items) && rx.items.length > 0 && (
                <table className="emr-print-table">
                  <thead>
                    <tr>
                      <th>STT</th>
                      <th>Tên thuốc</th>
                      <th>Liều dùng &amp; Cách dùng</th>
                      <th>Thời gian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rx.items.map((item, idx) => (
                      <tr key={item.ma_chi_tiet_don_thuoc || idx}>
                        <td>{idx + 1}</td>
                        <td>{item.ten_thuoc || item.ten_thuoc_bo_sung || item.ma_thuoc}</td>
                        <td>{item.lieu_dung}</td>
                        <td>{item.thoi_gian_dung}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {Array.isArray(rx.stop_instructions) && rx.stop_instructions.length > 0 && (
                <div style={{ marginTop: '4pt' }}>
                  <strong>Lưu ý ngừng thuốc trước tái khám / xét nghiệm:</strong>{' '}
                  {rx.stop_instructions.map((s) => `${s.thuoc_can_ngung}${s.thoi_gian_ngung_ngay != null ? ` (ngừng trước ${s.thoi_gian_ngung_ngay} ngày)` : ''}`).join('; ')}
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="emr-print-section">
        <h3>IV. DẶN DÒ &amp; HẸN TÁI KHÁM</h3>
        <div><strong>Ngày hẹn tái khám:</strong> {visit.common?.ngay_hen_tai_kham || 'Theo chỉ định khi có triệu chứng bất thường'}</div>
        {visit.common?.huong_xu_tri_lan_sau && (
          <div><strong>Hướng xử trí dự kiến lần sau:</strong> {visit.common.huong_xu_tri_lan_sau}</div>
        )}
        {visit.common?.dan_do && (
          <div><strong>Lời dặn bệnh nhân:</strong> {visit.common.dan_do}</div>
        )}
      </section>

      <div className="emr-print-signatures">
        <div>
          <strong>NGƯỜI BỆNH</strong>
          <div style={{ marginTop: '36pt' }}>{person.ho_ten || ''}</div>
        </div>
        <div>
          <strong>BÁC SĨ KHÁM BỆNH</strong>
          <div style={{ marginTop: '36pt' }}>{doctorName || ''}</div>
        </div>
      </div>
    </article>
  )
}
