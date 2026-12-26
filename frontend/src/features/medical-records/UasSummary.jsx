import { useId, useState } from 'react'
import { DeferredDetails } from '../../shared/ui/DeferredDetails.jsx'
import { DataTable, FieldDetails, RemoteTable, ResourceState } from '../../shared/ui/DataView.jsx'
import { MutationStatus } from '../../shared/ui/MutationStatus.jsx'
import { useMutation } from '../../shared/use-mutation.js'
import { useResource } from '../../shared/use-resource.js'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { AasTrendChart } from './ScoreTrendChart.jsx'

const assessmentFields = [
  ['ma_phien_kham_man', 'Mã phiên khám mạn'],
  ['ma_nguoi_danh_gia', 'Mã người đánh giá'],
  ['hss7_san_phu_khong_dung_thuoc', 'HSS7 · không dùng thuốc'],
  ['iss7_ngua_khong_dung_thuoc', 'ISS7 · không dùng thuốc'],
  ['uas7_tong_khong_dung_thuoc', 'UAS7 đã lưu · không dùng thuốc'],
  ['hss7_san_phu_dung_thuoc_deu', 'HSS7 · dùng thuốc đều'],
  ['iss7_ngua_dung_thuoc_deu', 'ISS7 · dùng thuốc đều'],
  ['uas7_tong_dung_thuoc_deu', 'UAS7 đã lưu · dùng thuốc đều'],
  ['hss7_san_phu_dung_thuoc_khong_deu', 'HSS7 · dùng thuốc không đều'],
  ['iss7_ngua_dung_thuoc_khong_deu', 'ISS7 · dùng thuốc không đều'],
  ['uas7_tong_dung_thuoc_khong_deu', 'UAS7 đã lưu · dùng thuốc không đều'],
  ['ghi_chu', 'Ghi chú'],
]

const cycleSummaryFields = [
  ['cycle_id', 'Mã chu kỳ'],
  ['record_id', 'Mã hồ sơ phạm vi'],
  ['ngay_bat_dau', 'Ngày bắt đầu'],
  ['ngay_ket_thuc', 'Ngày kết thúc'],
  ['trang_thai_chu_ky', 'Trạng thái chu kỳ'],
  ['so_ngay_ghi_nhan_trong_ho_so', 'Số ngày đã ghi nhận (trong hồ sơ)'],
  ['so_ngay_hop_le_trong_ho_so', 'Số ngày hợp lệ (trong hồ sơ)'],
  ['so_ngay_khong_hop_le_trong_ho_so', 'Số ngày không hợp lệ (trong hồ sơ)'],
  ['so_ngay_thieu_trong_ho_so', 'Số ngày còn thiếu so với 7 ngày'],
  ['du_7_ngay_hop_le_trong_ho_so', 'Đủ 7/7 ngày hợp lệ trong phạm vi hồ sơ'],
  ['tong_hss_hop_le', 'Tổng HSS (ngày hợp lệ trong hồ sơ)'],
  ['tong_iss_hop_le', 'Tổng ISS (ngày hợp lệ trong hồ sơ)'],
  ['tong_uas_hop_le', 'Tổng UAS (ngày hợp lệ trong hồ sơ)'],
  ['uas7_chinh_thuc_trong_ho_so', 'UAS7 tuần hoàn chỉnh (trong hồ sơ)'],
]

const medicationGroupLabels = [
  ['KHONG_DUNG_THUOC', 'Không dùng thuốc'],
  ['DUNG_THUOC_DEU', 'Dùng thuốc đều'],
  ['DUNG_THUOC_KHONG_DEU', 'Dùng thuốc không đều'],
  ['chua_ghi_nhan_thuoc', 'Chưa ghi nhận trạng thái thuốc'],
]

const promsFields = [
  ['ma_ket_qua_proms', 'Mã kết quả PROMs'],
  ['ma_phien_kham_man', 'Mã phiên khám mạn'],
  ['uct_diem', 'Điểm UCT (0..16)'],
  ['aect_diem', 'Điểm AE-CT (0..16)'],
  ['act_diem_legacy', 'Điểm ACT (thang cũ, 0..16)'],
  ['dlqi_diem', 'Điểm DLQI (0..30)'],
  ['cu_q2ol_diem', 'Điểm CU-Q2oL'],
  ['thoi_diem_cap_nhat', 'Thời điểm cập nhật'],
]

const aasFields = [
  ['ma_nhat_ky_aas', 'Mã nhật ký AAS'],
  ['ngay_theo_doi', 'Ngày theo dõi'],
  ['co_dot_sung_phu', 'Có đợt sưng phù'],
  ['thoi_diem_xuat_hien', 'Khung giờ xuất hiện'],
  ['muc_kho_chiu', 'Mức khó chịu (0..3)'],
  ['han_che_hoat_dong', 'Hạn chế hoạt động (0..3)'],
  ['anh_huong_ngoai_hinh', 'Ảnh hưởng ngoại hình (0..3)'],
  ['do_nang_tong_the', 'Độ nặng tổng thể (0..3)'],
  ['diem_aas_ngay', 'Điểm AAS ngày (đã lưu)'],
  ['thoi_diem_cap_nhat', 'Thời điểm cập nhật'],
]

const provocationFields = [
  ['ma_phien_nghiem_phap', 'Mã phiên nghiệm pháp'],
  ['ma_phien_kham', 'Mã phiên khám mạn'],
  ['ngung_khang_histamine', 'Đã ngừng kháng histamine'],
  ['thoi_gian_ngung_histamine', 'Thời gian ngừng histamine (ngày)'],
  ['ngung_corticoid', 'Đã ngừng corticoid'],
  ['thoi_gian_ngung_corticoid', 'Thời gian ngừng corticoid (ngày)'],
  ['thoi_diem_cap_nhat', 'Thời điểm cập nhật'],
]

export function UasCycleRecordPreview({ recordPath, cycleId }) {
  const state = useResource(`${recordPath}/uas-cycles/${encodeURIComponent(cycleId)}/summary`)
  if (state.loading || state.error) return <ResourceState {...state} />
  const summary = state.data
  if (!summary || typeof summary !== 'object') {
    return <p role="alert">Không đọc được tổng hợp chu kỳ trong phạm vi hồ sơ.</p>
  }
  const displaySummary = {
    ...summary,
    uas7_chinh_thuc_trong_ho_so: summary.uas7_chinh_thuc_trong_ho_so ?? 'Chưa đủ 7 ngày hợp lệ',
  }
  const medicationRows = summary.theo_nhom_thuoc && typeof summary.theo_nhom_thuoc === 'object'
    ? medicationGroupLabels.map(([key, label]) => {
        const group = summary.theo_nhom_thuoc[key] || { so_ngay_hop_le: 0, tong_hss: null, tong_iss: null, tong_uas: null }
        return {
          nhom_key: key,
          nhom_thuoc: label,
          so_ngay_hop_le: group.so_ngay_hop_le ?? 0,
          tong_hss: group.tong_hss ?? null,
          tong_iss: group.tong_iss ?? null,
          tong_uas: group.tong_uas ?? null,
        }
      })
    : []
  return <div className="clinical-detail">
    <p>Dữ liệu hiển thị trong phạm vi hồ sơ hiện tại.</p>
    <FieldDetails record={displaySummary} fields={cycleSummaryFields} />
    {medicationRows.length > 0 && <>
      <h3>Tổng hợp theo nhóm trạng thái dùng thuốc (ngày hợp lệ)</h3>
      <DataTable
        title={`Tổng hợp dùng thuốc chu kỳ ${summary.cycle_id}`}
        items={medicationRows}
        idField="nhom_key"
        columns={[
          ['nhom_thuoc', 'Nhóm dùng thuốc'],
          ['so_ngay_hop_le', 'Số ngày hợp lệ'],
          ['tong_hss', 'Tổng HSS'],
          ['tong_iss', 'Tổng ISS'],
          ['tong_uas', 'Tổng UAS'],
        ]}
      />
    </>}
    <h3>Nhật ký ngày thuộc chu kỳ #{summary.cycle_id} trong hồ sơ này</h3>
    <DataTable
      title={`Nhật ký chu kỳ ${summary.cycle_id}`}
      items={Array.isArray(summary.days) ? summary.days : []}
      idField="ma_nhat_ky_uas"
      columns={[
        ['ngay_cham_diem', 'Ngày chấm'],
        ['ngay_thu_may_trong_chu_ky', 'Ngày thứ (1..7)'],
        ['diem_san_phu_hss', 'HSS · Sẩn phù'],
        ['diem_ngua_iss', 'ISS · Ngứa'],
        ['diem_uas_ngay', 'UAS ngày'],
        ['trang_thai_ngay', 'Trạng thái ngày'],
        ['trang_thai_dung_thuoc', 'Trạng thái dùng thuốc đã lưu'],
      ]}
    />
  </div>
}

export function UasCyclesTable({ path, recordPath = null, title = 'Chu kỳ theo dõi UAS7 đã lưu', validCountLabel = 'Số ngày hợp lệ', refreshKey = 0 }) {
  return <RemoteTable
    title={title}
    path={path}
    refreshKey={refreshKey}
    idField="ma_chu_ky"
    columns={[
      ['ma_chu_ky', 'Mã chu kỳ'],
      ['ngay_bat_dau', 'Ngày bắt đầu'],
      ['ngay_ket_thuc', 'Ngày kết thúc'],
      ['trang_thai_chu_ky', 'Trạng thái chu kỳ'],
      ['so_ngay_hop_le', validCountLabel],
    ]}
    renderDetails={recordPath ? (item) => <UasCycleRecordPreview recordPath={recordPath} cycleId={item.ma_chu_ky} /> : undefined}
  />
}

export function ChronicScalesSummary({ recordPath, refreshKey = 0 }) {
  return <DeferredDetails summary="PROMs, nhật ký AAS và nghiệm pháp kích thích đã lưu (chỉ đọc)">
    <p>Chỉ hiển thị dữ liệu đã lưu thuộc hồ sơ mề đay mạn này; hệ thống không tự tính điểm tuần AAS7 từ nhật ký ngày và không tự kết luận chẩn đoán.</p>
    <RemoteTable
      title="Kết quả đo lường PROMs đã lưu"
      path={`${recordPath}/proms`}
      refreshKey={refreshKey}
      idField="ma_ket_qua_proms"
      columns={[
        ['ma_ket_qua_proms', 'Mã PROMs'],
        ['ngay_kham', 'Ngày khám'],
        ['lan_kham_thu', 'Lần khám'],
        ['uct_diem', 'UCT'],
        ['aect_diem', 'AE-CT'],
        ['dlqi_diem', 'DLQI'],
        ['cu_q2ol_diem', 'CU-Q2oL'],
      ]}
      renderDetails={(item) => <FieldDetails record={item} fields={promsFields} />}
    />
    <RemoteTable
      title="Nhật ký phù mạch AAS hằng ngày gắn hồ sơ"
      path={`${recordPath}/aas`}
      refreshKey={refreshKey}
      idField="ma_nhat_ky_aas"
      columns={[
        ['ngay_theo_doi', 'Ngày theo dõi'],
        ['co_dot_sung_phu', 'Có đợt sưng phù'],
        ['diem_aas_ngay', 'Điểm AAS ngày'],
      ]}
      renderDetails={(item) => <FieldDetails record={item} fields={aasFields} />}
    />
    <AasTrendChart path={`${recordPath}/aas`} refreshKey={refreshKey} />
    <RemoteTable
      title="Nghiệm pháp kích thích đã lưu"
      path={`${recordPath}/provocation-tests`}
      refreshKey={refreshKey}
      idField="ma_phien_nghiem_phap"
      columns={[
        ['ma_phien_nghiem_phap', 'Mã phiên nghiệm pháp'],
        ['ngay_kham', 'Ngày khám'],
        ['lan_kham_thu', 'Lần khám'],
        ['ngung_khang_histamine', 'Ngừng kháng histamine'],
        ['ngung_corticoid', 'Ngừng corticoid'],
      ]}
      renderDetails={(item) => <div className="clinical-detail">
        <FieldDetails record={item} fields={provocationFields} />
        <h3>Chi tiết kết quả từng loại nghiệm pháp</h3>
        <DataTable
          title={`Kết quả nghiệm pháp ${item.ma_phien_nghiem_phap}`}
          items={Array.isArray(item.items) ? item.items : []}
          idField="ma_chi_tiet_ket_qua_nghiem_phap"
          columns={[
            ['ten_nghiem_phap', 'Loại nghiệm pháp'],
            ['ket_qua', 'Kết quả'],
            ['nguong_gia_tri_so', 'Ngưỡng số'],
            ['nguong_gia_tri_chu', 'Ngưỡng chữ'],
            ['don_vi_do', 'Đơn vị'],
            ['diem_ngua_nrs', 'NRS ngứa'],
            ['diem_bong_rat_nrs', 'NRS bỏng rát'],
            ['diem_dau_nrs', 'NRS đau'],
            ['can_nguyen_khac_ten', 'Căn nguyên khác'],
          ]}
        />
      </div>}
    />
  </DeferredDetails>
}

export function UasAssessmentEntryForm({ path, recordPath, reload, recovery = null }) {
  const id = useId()
  const [error, setError] = useState('')
  const mutation = useMutation(`${path}/uas-assessments`, 'POST', reload, { recovery, kind: 'create' })

  function parseOptionalInt(raw, min, max, label) {
    const text = String(raw ?? '').trim()
    if (!text) return null
    if (!/^\d+$/.test(text)) throw new Error(`${label} phải là số nguyên từ ${min} đến ${max}.`)
    const num = Number(text)
    if (num < min || num > max) throw new Error(`${label} phải nằm trong khoảng ${min}..${max}.`)
    return num
  }

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    let payload
    try {
      payload = {
        du_du_lieu_7_ngay: form.get('du_du_lieu_7_ngay') === 'true',
        hss7_san_phu_dung_thuoc_deu: parseOptionalInt(form.get('hss7_san_phu_dung_thuoc_deu'), 0, 21, 'HSS7 dùng thuốc đều'),
        iss7_ngua_dung_thuoc_deu: parseOptionalInt(form.get('iss7_ngua_dung_thuoc_deu'), 0, 21, 'ISS7 dùng thuốc đều'),
        uas7_tong_dung_thuoc_deu: parseOptionalInt(form.get('uas7_tong_dung_thuoc_deu'), 0, 42, 'UAS7 tổng dùng thuốc đều'),
        hss7_san_phu_khong_dung_thuoc: parseOptionalInt(form.get('hss7_san_phu_khong_dung_thuoc'), 0, 21, 'HSS7 không dùng thuốc'),
        iss7_ngua_khong_dung_thuoc: parseOptionalInt(form.get('iss7_ngua_khong_dung_thuoc'), 0, 21, 'ISS7 không dùng thuốc'),
        uas7_tong_khong_dung_thuoc: parseOptionalInt(form.get('uas7_tong_khong_dung_thuoc'), 0, 42, 'UAS7 tổng không dùng thuốc'),
        hss7_san_phu_dung_thuoc_khong_deu: parseOptionalInt(form.get('hss7_san_phu_dung_thuoc_khong_deu'), 0, 21, 'HSS7 dùng thuốc không đều'),
        iss7_ngua_dung_thuoc_khong_deu: parseOptionalInt(form.get('iss7_ngua_dung_thuoc_khong_deu'), 0, 21, 'ISS7 dùng thuốc không đều'),
        uas7_tong_dung_thuoc_khong_deu: parseOptionalInt(form.get('uas7_tong_dung_thuoc_khong_deu'), 0, 42, 'UAS7 tổng dùng thuốc không đều'),
        ghi_chu: String(form.get('ghi_chu') || '').trim() || null,
      }
      const hasAny = Object.entries(payload).some(([k, v]) => k !== 'du_du_lieu_7_ngay' && v !== null)
      if (!hasAny) throw new Error('Vui lòng nhập ít nhất một chỉ số UAS7/HSS7/ISS7 hoặc nhận xét lâm sàng.')
    } catch (err) {
      setError(err.message)
      return
    }
    setError('')
    mutation.save(payload)
  }

  return (
    <details>
      <summary>Ghi nhận đánh giá mức độ hoạt động bệnh UAS7 (mạn)</summary>
      <form key={mutation.recovery.generation} onSubmit={submit} className="intake-form" aria-busy={mutation.pending}>
        <fieldset disabled={mutation.pending || mutation.requiresReadback}>
          <legend>Đánh giá mức độ hoạt động bệnh UAS7</legend>
          <label htmlFor={`${id}-full7`}>Đủ dữ liệu 7 ngày
            <select id={`${id}-full7`} name="du_du_lieu_7_ngay" defaultValue="true">
              <option value="true">Có (đủ 7/7 ngày)</option>
              <option value="false">Chưa đủ 7 ngày</option>
            </select>
          </label>
          <label htmlFor={`${id}-hss-reg`}>HSS7 · Sẩn phù khi dùng thuốc đều (0..21)
            <input id={`${id}-hss-reg`} name="hss7_san_phu_dung_thuoc_deu" type="number" min="0" max="21" />
          </label>
          <label htmlFor={`${id}-iss-reg`}>ISS7 · Ngứa khi dùng thuốc đều (0..21)
            <input id={`${id}-iss-reg`} name="iss7_ngua_dung_thuoc_deu" type="number" min="0" max="21" />
          </label>
          <label htmlFor={`${id}-uas-reg`}>UAS7 tổng · Dùng thuốc đều (0..42)
            <input id={`${id}-uas-reg`} name="uas7_tong_dung_thuoc_deu" type="number" min="0" max="42" />
          </label>
          <label htmlFor={`${id}-hss-no`}>HSS7 · Không dùng thuốc (0..21)
            <input id={`${id}-hss-no`} name="hss7_san_phu_khong_dung_thuoc" type="number" min="0" max="21" />
          </label>
          <label htmlFor={`${id}-iss-no`}>ISS7 · Không dùng thuốc (0..21)
            <input id={`${id}-iss-no`} name="iss7_ngua_khong_dung_thuoc" type="number" min="0" max="21" />
          </label>
          <label htmlFor={`${id}-uas-no`}>UAS7 tổng · Không dùng thuốc (0..42)
            <input id={`${id}-uas-no`} name="uas7_tong_khong_dung_thuoc" type="number" min="0" max="42" />
          </label>
          <label htmlFor={`${id}-hss-irr`}>HSS7 · Dùng thuốc không đều (0..21)
            <input id={`${id}-hss-irr`} name="hss7_san_phu_dung_thuoc_khong_deu" type="number" min="0" max="21" />
          </label>
          <label htmlFor={`${id}-iss-irr`}>ISS7 · Dùng thuốc không đều (0..21)
            <input id={`${id}-iss-irr`} name="iss7_ngua_dung_thuoc_khong_deu" type="number" min="0" max="21" />
          </label>
          <label htmlFor={`${id}-uas-irr`}>UAS7 tổng · Dùng thuốc không đều (0..42)
            <input id={`${id}-uas-irr`} name="uas7_tong_dung_thuoc_khong_deu" type="number" min="0" max="42" />
          </label>
          <label htmlFor={`${id}-note`}>Nhận xét / ghi chú lâm sàng
            <textarea id={`${id}-note`} name="ghi_chu" rows={2} maxLength={4000} />
          </label>
          <button type="submit">{mutation.pending ? 'Đang lưu…' : 'Lưu đánh giá UAS7'}</button>
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <MutationStatus mutation={mutation} reload={reload} readback={{
          path: `${recordPath}/uas-assessments`,
          paginated: true,
          mode: 'create',
          idField: 'ma_danh_gia_hoat_dong',
          columns: [['ma_danh_gia_hoat_dong', 'Mã đánh giá'], ['ma_phien_kham_man', 'Mã phiên khám'], ['thoi_diem_danh_gia', 'Thời điểm']],
        }} />
      </form>
    </details>
  )
}

export function UasRecordSummary({ recordPath }) {
  return <DeferredDetails summary="Theo dõi UAS7 đã lưu (chỉ đọc)">
    <p>Chỉ hiển thị dữ liệu chu kỳ và đánh giá đã lưu thuộc phạm vi hồ sơ này; hệ thống không tự tính tổng tuần hoặc diễn giải lâm sàng.</p>
    <UasCyclesTable
      path={`${recordPath}/uas-cycles`}
      recordPath={recordPath}
      title="Chu kỳ UAS7 gắn hồ sơ"
      validCountLabel="Số ngày hợp lệ (trong hồ sơ)"
    />
    <RemoteTable
      title="Đánh giá mức độ hoạt động bệnh đã lưu"
      path={`${recordPath}/uas-assessments`}
      idField="ma_danh_gia_hoat_dong"
      columns={[
        ['ma_danh_gia_hoat_dong', 'Mã đánh giá'],
        ['ngay_kham', 'Ngày khám'],
        ['lan_kham_thu', 'Lần khám'],
        ['du_du_lieu_7_ngay', 'Đủ dữ liệu 7 ngày'],
        ['thoi_diem_danh_gia', 'Thời điểm đánh giá'],
      ]}
      renderDetails={(item) => <FieldDetails record={item} fields={assessmentFields} />}
    />
    <ChronicScalesSummary recordPath={recordPath} />
  </DeferredDetails>
}

const weeklySeverityFields = [
  ['week_score', 'Điểm UAS7 (7 ngày)'],
  ['severity_label', 'Mức độ bệnh (theo máy chủ)'],
  ['completed_days', 'Số ngày đã chấm'],
]

export function UasWeeklySeverityCard({ patientId, refreshKey = 0 }) {
  const { session } = useSession()
  const id = useId()
  const [startDate, setStartDate] = useState('')
  const canRead = Boolean(patientId && hasAllowedAction(session?.user, 'uas.read'))
  const query = startDate ? `?start_date=${encodeURIComponent(startDate)}` : ''
  const state = useResource(`/uas7-scores/week/${encodeURIComponent(patientId || '')}${query}`, { enabled: canRead, refreshKey })
  if (!canRead) return null
  const completedDays = Number(state.data?.completed_days ?? 0)
  const weekScoreNum = Number(state.data?.week_score ?? 0)
  const severityClass = weekScoreNum >= 16 ? 'badge badge-severity-high' : weekScoreNum >= 7 ? 'badge badge-severity-mid' : 'badge badge-severity-low'
  return <section aria-label="Tổng hợp mức độ UAS7 7 ngày">
    <h2>Tổng hợp mức độ UAS7 7 ngày {state.data?.severity_label && <span className={severityClass}>{state.data.severity_label}</span>}</h2>
    <p><small>Tổng hợp từ các ngày chấm điểm hợp lệ trong cửa sổ 7 ngày.</small></p>
    <div className="filters">
      <label htmlFor={`${id}-start`}>Từ ngày (bỏ trống = 7 ngày gần nhất)<input id={`${id}-start`} name="uas_week_start_date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
      {startDate && <button type="button" className="secondary" onClick={() => setStartDate('')}>Về 7 ngày gần nhất</button>}
    </div>
    <ResourceState {...state} />
    {!state.loading && !state.error && state.data && typeof state.data === 'object' && <>
      <FieldDetails record={state.data} fields={weeklySeverityFields} />
      {Number.isFinite(completedDays) && completedDays < 7 && (
        <p role="status"><small>{completedDays === 0 ? 'Chưa có ngày chấm điểm hợp lệ nào trong cửa sổ 7 ngày này.' : `Mới có ${completedDays}/7 ngày hợp lệ trong cửa sổ tuần này; chỉ số mang tính tham khảo tạm thời.`}</small></p>
      )}
    </>}
  </section>
}
