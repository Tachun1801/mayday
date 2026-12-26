import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activeRecord,
  addCalendarDays,
  buildConsultationPatchPayload,
  buildConsultationPayload,
  buildCycleRecoveryContext,
  createCyclePayload,
  dailyAasPayload,
  dailyPayload,
  eligibleCyclesForDay,
  matchCycleConflictReadback,
  matchCycleReadback,
  msUntilNextVietnamDay,
  ownRecord,
  recordStatus,
  redFlagScreeningPayload,
  todayInVietnam,
} from '../src/features/patient-portal/portal.js'
import { buildPromsPayload, buildProvocationPayload } from '../src/features/medical-records/chronic-scales.js'
import * as portalRecovery from '../src/features/patient-portal/portal.js'

const answeredNo = {
  co_kho_tho_kho_khe_nghen_hong: false,
  co_chong_mat_tuc_nguc_sap_ngat: false,
  co_sung_moi_luoi_co_hong: false,
  co_dau_bung_non_lien_tuc: false,
}

test('screening refuses unanswered and coerced answers instead of recording negative symptoms', () => {
  for (const answers of [{}, { ...answeredNo, co_dau_bung_non_lien_tuc: null }, { ...answeredNo, co_dau_bung_non_lien_tuc: 'false' }]) {
    assert.throws(() => redFlagScreeningPayload({ answers }), /trả lời đủ/)
  }
  assert.equal(redFlagScreeningPayload({ answers: answeredNo }).co_dau_bung_non_lien_tuc, false)
})

test('screening UUID recovery requires matching patient, operation and complete answers', () => {
  const uuid = '11111111-1111-4111-8111-111111111111'
  const payload = redFlagScreeningPayload({ answers: answeredNo, applicationSessionId: uuid })
  assert.equal(payload.ma_phien_ung_dung, uuid)
  const snapshot = { patient_id: '11', payload }
  const row = { ...payload, ma_luot_sang_loc: '71', phien_ban_bo_cau_hoi: 'APP_GD1_V1', co_nguy_co_phan_ve: false, ket_qua_dieu_huong: 'CHUYEN_BUOC_1' }
  assert.equal(portalRecovery.matchScreeningReadback([row], snapshot, '11'), row)
  for (const rows of [[], [{ ...row, ma_phien_ung_dung: '22222222-2222-4222-8222-222222222222' }], [{ ...row, co_sung_moi_luoi_co_hong: true }], [row, row]]) {
    assert.equal(portalRecovery.matchScreeningReadback(rows, snapshot, '11'), null)
  }
  assert.equal(portalRecovery.matchScreeningReadback([row], snapshot, '12'), null)
  assert.throws(() => redFlagScreeningPayload({ answers: answeredNo, applicationSessionId: 'bad' }), /UUID/)
})

test('AAS recovery pins request day and all scores rather than accepting any row in the record', () => {
  const snapshot = { ma_ho_so_man: '21', ngay_theo_doi: '2026-11-30', co_dot_sung_phu: true, thoi_diem_xuat_hien: null,
    muc_kho_chiu: 0, han_che_hoat_dong: 1, anh_huong_ngoai_hinh: 2, do_nang_tong_the: 3 }
  const row = { ...snapshot, ma_nhat_ky_aas: '41', diem_aas_ngay: 6 }
  assert.equal(portalRecovery.matchDailyAasReadback([row], snapshot, '21'), row)
  for (const rows of [[], [{ ...row, ngay_theo_doi: '2026-11-29' }], [{ ...row, muc_kho_chiu: 1 }], [{ ...row, ma_ho_so_man: '22' }], [row, row]]) {
    assert.equal(portalRecovery.matchDailyAasReadback(rows, snapshot, '21'), null)
  }
  assert.equal(portalRecovery.matchDailyAasReadback([row], snapshot, '22'), null)
})

test('portal ownership rejects other patients, malformed responses and unsafe identifiers including dual identities', () => {
  assert.equal(ownRecord({ ma_ho_so: '9007199254740993', ma_benh_nhan: '11' }, '11'), true)
  for (const record of [null, {}, { ma_ho_so: '21', ma_benh_nhan: '12' }, { ma_ho_so: '9223372036854775808', ma_benh_nhan: '11' }]) assert.equal(ownRecord(record, '11'), false)
  assert.equal(ownRecord({ ma_ho_so: '21', ma_benh_nhan: '11', assigned_to_current_doctor: true }, '12'), false)
  assert.equal(activeRecord({ trang_thai: 'draft' }), true)
  assert.equal(activeRecord({ trang_thai: 'in_progress' }), true)
  for (const status of ['completed', 'pending', 'cancelled', undefined]) assert.equal(activeRecord({ trang_thai: status }), false)
  assert.equal(recordStatus('completed'), 'Đã hoàn tất')
  assert.equal(recordStatus('draft', false), 'Chờ bác sĩ tiếp nhận')
  assert.equal(recordStatus('draft', true), 'Đã tiếp nhận · chờ bắt đầu khám')
  assert.equal(recordStatus('draft'), 'Đã tạo hồ sơ')
})

test('patient consultation payload enforces CAP/MAN choice, paired personal_history rules and partial pair patches', () => {
  assert.throws(() => buildConsultationPayload({}), /chọn mẫu khai báo/)
  assert.throws(() => buildConsultationPayload({ loai_benh_an: 'CAP', tien_su_gia_dinh: 'Co' }), /ghi rõ chi tiết/)
  assert.throws(() => buildConsultationPayload({ loai_benh_an: 'CAP', tien_su_di_ung: 'true' }), /ghi rõ chi tiết/)
  assert.throws(() => buildConsultationPayload({ loai_benh_an: 'CAP', tien_su_di_ung: 'false', tien_su_di_ung_ghi_ro: 'Extra' }), /xóa chi tiết/)

  const created = buildConsultationPayload({
    loai_benh_an: 'MAN',
    thoi_gian_khoi_phat_tuan: '6.5',
    tien_su_gia_dinh: 'Co',
    tien_su_gia_dinh_ghi_ro: 'Mẹ bị mề đay',
    da_dieu_tri_truoc_kham: 'true',
    tien_su_di_ung: 'true',
    tien_su_di_ung_ghi_ro: 'Dị ứng tôm',
    tien_su_co_dia: 'false',
    tien_su_co_dia_ghi_ro: '',
  })
  assert.deepEqual(created, {
    record: {
      loai_benh_an: 'MAN',
      thoi_gian_khoi_phat_tuan: '6.5',
      tien_su_gia_dinh: 'Co',
      tien_su_gia_dinh_ghi_ro: 'Mẹ bị mề đay',
      da_dieu_tri_truoc_kham: true,
    },
    personal_history: {
      tien_su_di_ung: true,
      tien_su_di_ung_ghi_ro: 'Dị ứng tôm',
      tien_su_co_dia: false,
      tien_su_co_dia_ghi_ro: null,
    },
  })

  // Partial patch sends only changed pairs
  const patched = buildConsultationPatchPayload(
    {
      thoi_gian_khoi_phat_tuan: '6.5',
      tien_su_gia_dinh: 'Co',
      tien_su_gia_dinh_ghi_ro: 'Mẹ bị mề đay',
      da_dieu_tri_truoc_kham: 'true',
      tien_su_di_ung: 'true',
      tien_su_di_ung_ghi_ro: 'Dị ứng tôm và cua',
      tien_su_co_dia: 'false',
      tien_su_co_dia_ghi_ro: '',
    },
    created.record,
    created.personal_history,
  )
  assert.deepEqual(patched, {
    personal_history: {
      tien_su_di_ung: true,
      tien_su_di_ung_ghi_ro: 'Dị ứng tôm và cua',
    },
  })
})

test('patient daily payload preserves zero and labels, rejects empty/out-of-range and has no client owner/generated fields', () => {
  assert.deepEqual(dailyPayload('21', '2026-11-07', '0', '3'), { ma_ho_so_man: '21', ngay_cham_diem: '2026-11-07', diem_san_phu_hss: 0, diem_ngua_iss: 3 })
  for (const score of ['', '-1', '4', '1.2', 'NaN', '00']) assert.throws(() => dailyPayload('21', '2026-11-07', score, '3'))
  assert.throws(() => dailyPayload('21 OR TRUE', '2026-11-07', '0', '3'))
  assert.equal(todayInVietnam(new Date('2026-11-06T17:00:00Z')), '2026-11-07')
  assert.equal(todayInVietnam(new Date('2026-11-06T16:59:59Z')), '2026-11-06')
  assert.equal(msUntilNextVietnamDay(new Date('2026-11-28T16:59:59.000Z')), 1000)
  assert.equal(msUntilNextVietnamDay(new Date('2026-11-28T17:00:00.000Z')), 86400000)
  assert.equal(msUntilNextVietnamDay(new Date('2026-11-28T05:00:00.000Z')), 12 * 60 * 60 * 1000)
})

test('T09-2 cycle create payload, eligible cycle filter and optional ma_chu_ky daily link', () => {
  assert.deepEqual(createCyclePayload('2026-11-30'), { ngay_bat_dau: '2026-11-30' })
  assert.throws(() => createCyclePayload('30-11-2026'))

  assert.deepEqual(dailyPayload('21', '2026-11-30', '2', '1', ''), {
    ma_ho_so_man: '21', ngay_cham_diem: '2026-11-30', diem_san_phu_hss: 2, diem_ngua_iss: 1,
  })
  assert.deepEqual(dailyPayload('21', '2026-11-30', '2', '1', '456'), {
    ma_ho_so_man: '21', ngay_cham_diem: '2026-11-30', diem_san_phu_hss: 2, diem_ngua_iss: 1, ma_chu_ky: '456',
  })
  assert.throws(() => dailyPayload('21', '2026-11-30', '2', '1', '0'))
  assert.throws(() => dailyPayload('21', '2026-11-30', '2', '1', '456 OR 1=1'))

  const cycles = [
    { ma_chu_ky: '10', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI' },
    { ma_chu_ky: '11', ngay_bat_dau: '2026-11-20', ngay_ket_thuc: '2026-11-26', trang_thai_chu_ky: 'DANG_THEO_DOI' },
    { ma_chu_ky: '12', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DA_DONG' },
  ]
  assert.deepEqual(eligibleCyclesForDay(cycles, '2026-11-30').map((item) => item.ma_chu_ky), ['10'])

  assert.equal(addCalendarDays('2026-11-30', 6), '2026-12-06')
  const snapshot = buildCycleRecoveryContext('21', '11', '2026-11-30')
  assert.deepEqual(snapshot, {
    record_id: '21',
    patient_id: '11',
    ngay_bat_dau: '2026-11-30',
    ngay_ket_thuc: '2026-12-06',
  })

  // Empty page, wrong start/end date, invalid ID, wrong status, wrong patient or multiple matches all return null
  assert.equal(matchCycleReadback([], snapshot), null)
  assert.equal(matchCycleReadback([{ ma_chu_ky: '10', ngay_bat_dau: '2026-11-29', ngay_ket_thuc: '2026-12-05', trang_thai_chu_ky: 'DANG_THEO_DOI' }], snapshot), null)
  assert.equal(matchCycleReadback([{ ma_chu_ky: '10', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-05', trang_thai_chu_ky: 'DANG_THEO_DOI' }], snapshot), null)
  assert.equal(matchCycleReadback([{ ma_chu_ky: 'bad-id', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06', trang_thai_chu_ky: 'DANG_THEO_DOI' }], snapshot), null)
  assert.equal(matchCycleReadback([{ ma_chu_ky: '10', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06', trang_thai_chu_ky: 'DA_DONG' }], snapshot), null)
  assert.equal(matchCycleReadback([{ ma_chu_ky: '10', ma_benh_nhan: '12', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06', trang_thai_chu_ky: 'DANG_THEO_DOI' }], snapshot), null)
  assert.equal(matchCycleReadback([
    { ma_chu_ky: '10', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06', trang_thai_chu_ky: 'DANG_THEO_DOI' },
    { ma_chu_ky: '11', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06', trang_thai_chu_ky: 'DANG_THEO_DOI' },
  ], snapshot), null)

  const exactRow = { ma_chu_ky: '456', ngay_bat_dau: '2026-11-30', ngay_ket_thuc: '2026-12-06', trang_thai_chu_ky: 'DANG_THEO_DOI' }
  assert.deepEqual(matchCycleReadback([
    { ma_chu_ky: '10', ngay_bat_dau: '2026-11-20', ngay_ket_thuc: '2026-11-26', trang_thai_chu_ky: 'DANG_THEO_DOI' },
    exactRow,
  ], snapshot), exactRow)
  assert.ok(matchCycleConflictReadback([
    { ma_chu_ky: '10', ngay_bat_dau: '2026-11-28', ngay_ket_thuc: '2026-12-04', trang_thai_chu_ky: 'DANG_THEO_DOI' },
  ], snapshot))
})

test('K02 & N03 payload builders enforce clinical bounds and DDL invariants', () => {
  assert.deepEqual(dailyPayload('21', '2026-11-30', '2', '1', '456', 'DUNG_THUOC_DEU'), {
    ma_ho_so_man: '21',
    ngay_cham_diem: '2026-11-30',
    diem_san_phu_hss: 2,
    diem_ngua_iss: 1,
    ma_chu_ky: '456',
    trang_thai_dung_thuoc: 'DUNG_THUOC_DEU',
  })
  assert.throws(() => dailyPayload('21', '2026-11-30', '2', '1', '', 'DUNG_SAI'))

  assert.deepEqual(buildPromsPayload({ uct_diem: '12', dlqi_diem: '8', cu_q2ol_diem: '24.50' }), {
    uct_diem: 12,
    aect_diem: null,
    act_diem_legacy: null,
    dlqi_diem: 8,
    cu_q2ol_diem: '24.50',
  })
  assert.throws(() => buildPromsPayload({}))
  assert.throws(() => buildPromsPayload({ uct_diem: '17' }))

  assert.deepEqual(dailyAasPayload({ recordId: '21', day: '2026-11-30', coDotSungPhu: false }), {
    ma_ho_so_man: '21',
    ngay_theo_doi: '2026-11-30',
    co_dot_sung_phu: false,
    thoi_diem_xuat_hien: null,
    muc_kho_chiu: null,
    han_che_hoat_dong: null,
    anh_huong_ngoai_hinh: null,
    do_nang_tong_the: null,
  })
  assert.throws(() => dailyAasPayload({ recordId: '21', day: '2026-11-30', coDotSungPhu: true, mucKhoChiu: '1' }))

  assert.deepEqual(buildProvocationPayload({
    ngungKhangHistamine: 'true',
    thoiGianNgungHistamine: '14',
    rows: [{
      loai_nghiem_phap: '2',
      la_can_nguyen_khac: false,
      ket_qua: 'Duong tinh',
      nguong_gia_tri_so: '15.5',
      don_vi_do: 'phut',
      diem_ngua_nrs: '6',
    }],
  }), {
    ngung_khang_histamine: true,
    thoi_gian_ngung_histamine: '14',
    ngung_corticoid: null,
    thoi_gian_ngung_corticoid: null,
    items: [{
      loai_nghiem_phap: '2',
      ket_qua: 'Duong tinh',
      nguong_gia_tri_so: '15.5',
      nguong_gia_tri_chu: null,
      don_vi_do: 'phut',
      diem_ngua_nrs: 6,
      diem_bong_rat_nrs: null,
      diem_dau_nrs: null,
      can_nguyen_khac_ten: null,
    }],
  })
  assert.throws(() => buildProvocationPayload({
    rows: [{ loai_nghiem_phap: '2', nguong_gia_tri_so: '10', nguong_gia_tri_chu: 'Nhe', don_vi_do: 'diem' }],
  }))
  assert.throws(() => buildProvocationPayload({
    rows: [{ loai_nghiem_phap: '9', la_can_nguyen_khac: true }],
  }))

  assert.deepEqual(redFlagScreeningPayload({ answers: answeredNo }), {
    co_kho_tho_kho_khe_nghen_hong: false,
    co_chong_mat_tuc_nguc_sap_ngat: false,
    co_sung_moi_luoi_co_hong: false,
    co_dau_bung_non_lien_tuc: false,
    xac_nhan_muon_goi_cap_cuu: null,
    da_nhan_nut_goi_cap_cuu: false,
    so_dien_thoai_cap_cuu: null,
    thoi_diem_nhan_nut_goi: null,
  })
  assert.throws(() => redFlagScreeningPayload({
    answers: { co_kho_tho_kho_khe_nghen_hong: true },
    xacNhanGoi: '',
  }))
})


test('buildConsultationPayload rejects thoi_gian_khoi_phat_tuan exceeding 10 integer digits', () => {
  assert.throws(() => buildConsultationPayload({ loai_benh_an: 'MAN', thoi_gian_khoi_phat_tuan: '10000000000' }))
  assert.equal(buildConsultationPayload({ loai_benh_an: 'MAN', thoi_gian_khoi_phat_tuan: '9999999999.99' }).record.thoi_gian_khoi_phat_tuan, '9999999999.99')
})

test('S2-24: parseRequestedRecordId and isEligibleUasRecord gate ?record= query safely', async () => {
  const { parseRequestedRecordId, isEligibleUasRecord } = await import('../src/features/patient-portal/portal.js')
  assert.equal(parseRequestedRecordId('42'), '42')
  assert.equal(parseRequestedRecordId('0'), null)
  assert.equal(parseRequestedRecordId('abc'), null)
  assert.equal(isEligibleUasRecord({ ma_ho_so: '42', ma_benh_nhan: '7', loai_benh_an: 'MAN', trang_thai: 'in_progress' }, '7'), true)
  assert.equal(isEligibleUasRecord({ ma_ho_so: '42', ma_benh_nhan: '7', loai_benh_an: 'CAP', trang_thai: 'in_progress' }, '7'), false)
  assert.equal(isEligibleUasRecord({ ma_ho_so: '42', ma_benh_nhan: '8', loai_benh_an: 'MAN', trang_thai: 'in_progress' }, '7'), false)
  assert.equal(isEligibleUasRecord({ ma_ho_so: '42', ma_benh_nhan: '7', loai_benh_an: 'MAN', trang_thai: 'completed' }, '7'), false)
})

test('S2-12: applyEmergencyCallButtonClick produces valid redFlagScreeningPayload satisfying ck_sanglocbaodongdo_goi_cap_cuu', async () => {
  const { applyEmergencyCallButtonClick } = await import('../src/features/patient-portal/portal.js')
  const clicked = applyEmergencyCallButtonClick({ nowIso: '2026-12-27T01:00:00.000Z', emergencyPhone: '115' })
  assert.deepEqual(clicked, {
    confirmCall: 'true',
    pressedCall: true,
    phoneInput: '115',
    pressedAt: '2026-12-27T01:00:00.000Z',
  })
  const payload = redFlagScreeningPayload({
    answers: { ...answeredNo, co_kho_tho_kho_khe_nghen_hong: true },
    xacNhanGoi: clicked.confirmCall,
    daNhanNutGoi: clicked.pressedCall,
    soDienThoaiCapCuu: clicked.phoneInput,
    thoiDiemNhanNutGoi: clicked.pressedAt,
  })
  assert.equal(payload.xac_nhan_muon_goi_cap_cuu, true)
  assert.equal(payload.da_nhan_nut_goi_cap_cuu, true)
  assert.equal(payload.so_dien_thoai_cap_cuu, '115')
  assert.equal(payload.thoi_diem_nhan_nut_goi, '2026-12-27T01:00:00.000Z')
})
