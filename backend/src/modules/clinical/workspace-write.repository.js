const { insertFields, updateFields } = require('./clinical-write.repository');
const { linkLabResult } = require('./sheet-labs.repository');
const {
  insertProms,
  insertUasAssessment,
  insertProvocationSession,
} = require('./chronic-scales.repository');
const { publishPatientNotificationSafely } = require('../notifications/notifications.publisher');

async function findRecordPatientId(client, recordId, staffId) {
  const { rows } = await client.query(
    `SELECT ma_benh_nhan::text AS patient_id FROM public.hosobenhan
     WHERE ma_ho_so = $1
       AND EXISTS (SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = public.hosobenhan.ma_ho_so AND v.ma_bac_si = $2)`,
    [recordId, staffId],
  );
  return rows[0]?.patient_id || null;
}

async function lockPatientForWorkspace(client, patientId, recordId, staffId) {
  const { rows } = await client.query(
    `SELECT p.ma_benh_nhan FROM public.benhnhan p
     WHERE p.ma_benh_nhan = $1
       AND EXISTS (
         SELECT 1 FROM public.hosobenhan h
         JOIN public.phienkham v ON v.ma_ho_so = h.ma_ho_so
         WHERE h.ma_ho_so = $2 AND h.ma_benh_nhan = p.ma_benh_nhan AND v.ma_bac_si = $3
       )
     FOR NO KEY UPDATE OF p`,
    [patientId, recordId, staffId],
  );
  return rows[0] || null;
}

async function upsertVitals(client, visitId, staffId, fields) {
  const { rows } = await client.query(
    `SELECT ma_dau_hieu_sinh_ton::text AS id
     FROM public.dauhieusinhton
     WHERE ma_phien_kham = $1 AND ma_bac_si = $2
     ORDER BY ma_dau_hieu_sinh_ton DESC
     LIMIT 1
     FOR UPDATE`,
    [visitId, staffId],
  );
  if (rows[0]) {
    await updateFields(client, 'dauhieusinhton', 'ma_dau_hieu_sinh_ton', rows[0].id, fields);
    return rows[0].id;
  }
  const inserted = await insertFields(client, 'dauhieusinhton', { ma_phien_kham: visitId, ma_bac_si: staffId }, fields);
  return String(inserted.ma_dau_hieu_sinh_ton || inserted.id);
}

async function syncChronicWhealLesions(client, visitId, items) {
  await client.query(
    `DELETE FROM public.chitiettonthuongsanphu
     WHERE ma_phien_kham = $1
       AND tinh_trang_dung_thuoc IN ('KHONG_DUNG_THUOC', 'CO_DUNG_THUOC')`,
    [visitId],
  );
  for (const item of items) {
    const { ma_dac_diem_san_phu, ...rest } = item;
    const fixed = { ma_phien_kham: visitId };
    if (ma_dac_diem_san_phu !== null) {
      fixed.ma_dac_diem_san_phu = ma_dac_diem_san_phu;
    }
    await insertFields(client, 'chitiettonthuongsanphu', fixed, rest);
  }
}

async function syncAcuteLesions(client, visitId, items) {
  await client.query(
    'DELETE FROM public.chitiettonthuongcaptinh WHERE ma_phien_kham = $1',
    [visitId],
  );
  for (const item of items) {
    await insertFields(client, 'chitiettonthuongcaptinh', { ma_phien_kham: visitId }, item);
  }
}

async function upsertUasAssessment(client, visitId, assessorId, input) {
  const { rows } = await client.query(
    `SELECT ma_danh_gia_hoat_dong::text AS id
     FROM public.danhgiamucdohoatdongbenh
     WHERE ma_phien_kham_man = $1
     ORDER BY ma_danh_gia_hoat_dong DESC
     LIMIT 1
     FOR UPDATE`,
    [visitId],
  );
  if (rows[0]) {
    await client.query(
      `UPDATE public.danhgiamucdohoatdongbenh
       SET du_du_lieu_7_ngay = $2,
           ma_nguoi_danh_gia = $3,
           hss7_san_phu_khong_dung_thuoc = $4,
           hss7_san_phu_dung_thuoc_deu = $5,
           hss7_san_phu_dung_thuoc_khong_deu = $6,
           iss7_ngua_khong_dung_thuoc = $7,
           iss7_ngua_dung_thuoc_deu = $8,
           iss7_ngua_dung_thuoc_khong_deu = $9,
           uas7_tong_khong_dung_thuoc = $10,
           uas7_tong_dung_thuoc_deu = $11,
           uas7_tong_dung_thuoc_khong_deu = $12,
           ghi_chu = $13,
           thoi_diem_danh_gia = CURRENT_TIMESTAMP
       WHERE ma_danh_gia_hoat_dong = $1
       RETURNING ma_danh_gia_hoat_dong::text AS id`,
      [
        rows[0].id,
        input.du_du_lieu_7_ngay,
        assessorId,
        input.hss7_san_phu_khong_dung_thuoc,
        input.hss7_san_phu_dung_thuoc_deu,
        input.hss7_san_phu_dung_thuoc_khong_deu,
        input.iss7_ngua_khong_dung_thuoc,
        input.iss7_ngua_dung_thuoc_deu,
        input.iss7_ngua_dung_thuoc_khong_deu,
        input.uas7_tong_khong_dung_thuoc,
        input.uas7_tong_dung_thuoc_deu,
        input.uas7_tong_dung_thuoc_khong_deu,
        input.ghi_chu,
      ],
    );
    return rows[0].id;
  }
  const created = await insertUasAssessment(client, visitId, assessorId, input);
  return created.assessment_id;
}

async function deleteUasAssessment(client, visitId) {
  await client.query('DELETE FROM public.danhgiamucdohoatdongbenh WHERE ma_phien_kham_man = $1', [visitId]);
}

async function deleteProms(client, visitId) {
  await client.query(
    `UPDATE public.ketquaproms
     SET uct_diem = NULL,
         aect_diem = NULL,
         dlqi_diem = NULL,
         cu_q2ol_diem = NULL,
         thoi_diem_cap_nhat = CURRENT_TIMESTAMP
     WHERE ma_phien_kham_man = $1 AND act_diem_legacy IS NOT NULL`,
    [visitId],
  );
  await client.query('DELETE FROM public.ketquaproms WHERE ma_phien_kham_man = $1 AND act_diem_legacy IS NULL', [visitId]);
}

async function upsertProms(client, visitId, input, { preserveActLegacy = false } = {}) {
  const { rows } = await client.query(
    `SELECT ma_ket_qua_proms::text AS id
     FROM public.ketquaproms
     WHERE ma_phien_kham_man = $1
     ORDER BY ma_ket_qua_proms DESC
     LIMIT 1
     FOR UPDATE`,
    [visitId],
  );
  if (rows[0]) {
    const actExpr = preserveActLegacy ? 'COALESCE($4, act_diem_legacy)' : '$4';
    await client.query(
      `UPDATE public.ketquaproms
       SET uct_diem = $2,
           aect_diem = $3,
           act_diem_legacy = ${actExpr},
           dlqi_diem = $5,
           cu_q2ol_diem = $6,
           thoi_diem_cap_nhat = CURRENT_TIMESTAMP
       WHERE ma_ket_qua_proms = $1
       RETURNING ma_ket_qua_proms::text AS id`,
      [rows[0].id, input.uct_diem, input.aect_diem, input.act_diem_legacy, input.dlqi_diem, input.cu_q2ol_diem],
    );
    return rows[0].id;
  }
  const created = await insertProms(client, visitId, input);
  return created.prom_id;
}

async function upsertProvocationSession(client, visitId, input) {
  const { rows } = await client.query(
    `SELECT ma_phien_nghiem_phap::text AS id
     FROM public.phiennghiemphapkichthich
     WHERE ma_phien_kham = $1
     FOR UPDATE`,
    [visitId],
  );
  if (rows[0]) {
    const sessionId = rows[0].id;
    await client.query(
      'DELETE FROM public.chitietketquanghiemphap WHERE ma_phien_nghiem_phap = $1',
      [sessionId],
    );
    if (!input.items.length) {
      await client.query(
        'DELETE FROM public.phiennghiemphapkichthich WHERE ma_phien_nghiem_phap = $1',
        [sessionId],
      );
      return null;
    }
    await client.query(
      `UPDATE public.phiennghiemphapkichthich
       SET ngung_khang_histamine = $2,
           thoi_gian_ngung_histamine = $3,
           ngung_corticoid = $4,
           thoi_gian_ngung_corticoid = $5,
           thoi_diem_cap_nhat = CURRENT_TIMESTAMP
       WHERE ma_phien_nghiem_phap = $1`,
      [
        sessionId,
        input.ngung_khang_histamine,
        input.thoi_gian_ngung_histamine,
        input.ngung_corticoid,
        input.thoi_gian_ngung_corticoid,
      ],
    );
    for (const item of input.items) {
      await client.query(
        `INSERT INTO public.chitietketquanghiemphap
          (ma_phien_nghiem_phap, loai_nghiem_phap, ket_qua, nguong_gia_tri_so, nguong_gia_tri_chu,
           don_vi_do, diem_ngua_nrs, diem_bong_rat_nrs, diem_dau_nrs, can_nguyen_khac_ten, la_can_nguyen_khac)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          sessionId,
          item.loai_nghiem_phap,
          item.ket_qua,
          item.nguong_gia_tri_so,
          item.nguong_gia_tri_chu,
          item.don_vi_do,
          item.diem_ngua_nrs,
          item.diem_bong_rat_nrs,
          item.diem_dau_nrs,
          item.can_nguyen_khac_ten,
          item.la_can_nguyen_khac,
        ],
      );
    }
    return sessionId;
  }
  if (!input.items.length) return null;
  const created = await insertProvocationSession(client, visitId, input);
  return created.provocation_id;
}

async function upsertLabResult(client, visitId, recordType, { common, detail, subtypeTable }) {
  const { rows } = await client.query(
    `SELECT ma_ket_qua_can_lam_sang::text AS id
     FROM public.ketquacanlamsang
     WHERE ma_phien_kham = $1
     ORDER BY ma_ket_qua_can_lam_sang DESC
     LIMIT 1
     FOR UPDATE`,
    [visitId],
  );
  if (rows[0]) {
    const resultId = rows[0].id;
    await updateFields(client, 'ketquacanlamsang', 'ma_ket_qua_can_lam_sang', resultId, common);
    await updateFields(client, subtypeTable, 'ma_ket_qua_can_lam_sang', resultId, detail);
    return { resultId, inserted: false };
  }
  const row = await insertFields(
    client,
    'ketquacanlamsang',
    { ma_phien_kham: visitId, loai_ket_qua_can_lam_sang: recordType },
    common,
  );
  const resultId = String(row.ma_ket_qua_can_lam_sang);
  await insertFields(client, subtypeTable, { ma_ket_qua_can_lam_sang: resultId }, detail);
  return { resultId, inserted: true };
}

function isLabCatalogItemSatisfied(resultColumns, mergedResultRow, subtypeTable = null) {
  if (!mergedResultRow || !Array.isArray(resultColumns) || resultColumns.length === 0) {
    return false;
  }
  const applicableCols = [];
  for (const rawCol of resultColumns) {
    const trimmed = String(rawCol || '').trim();
    if (!trimmed) return false;
    const dotIndex = trimmed.indexOf('.');
    if (dotIndex !== -1) {
      const table = trimmed.slice(0, dotIndex).trim();
      const col = trimmed.slice(dotIndex + 1).trim();
      if (!col) return false;
      if (subtypeTable && table !== 'ketquacanlamsang' && table !== subtypeTable) {
        continue;
      }
      applicableCols.push(col);
    } else {
      applicableCols.push(trimmed);
    }
  }
  if (applicableCols.length === 0) return false;
  for (const col of applicableCols) {
    if (col === 'asst_duong_kinh_mm' && mergedResultRow.test_huyet_thanh_tu_than === 'Am tinh') {
      continue;
    }
    const val = mergedResultRow[col];
    if (val === null || val === undefined) return false;
    if (typeof val === 'string' && (val.trim() === '' || val.trim() === 'Chua lam')) return false;
  }
  return true;
}

async function fulfillPendingLabOrders(client, { recordId, visitId, staffId, resultId, subtypeTable }) {
  const { rows: resultRows } = await client.query(
    `SELECT k.*, sub.*
     FROM public.ketquacanlamsang k
     LEFT JOIN public.${subtypeTable} sub ON sub.ma_ket_qua_can_lam_sang = k.ma_ket_qua_can_lam_sang
     WHERE k.ma_ket_qua_can_lam_sang = $1
     LIMIT 1`,
    [resultId],
  );
  const mergedResult = resultRows[0] || null;
  if (!mergedResult) return 0;

  const { rows: pendingItems } = await client.query(
    `SELECT c.ma_chi_dinh::text AS lab_request_id,
            i.ma_can_lam_sang AS code,
            d.cot_ket_qua AS result_columns
     FROM public.chidinhcanlamsang c
     JOIN public.phienkham pk ON pk.ma_phien_kham = c.ma_phien_kham
     JOIN public.chitietchidinhcanlamsang i ON i.ma_chi_dinh = c.ma_chi_dinh
     JOIN public.danhmuccanlamsang d ON d.ma_can_lam_sang = i.ma_can_lam_sang
     WHERE pk.ma_ho_so = $1
       AND c.ma_phien_kham = $2
       AND c.ma_bac_si = $3
       AND c.trang_thai IN ('CHO_KET_QUA', 'MOT_PHAN')
       AND i.trang_thai = 'CHO_KET_QUA'
     ORDER BY c.ma_chi_dinh ASC, i.ma_chi_tiet ASC`,
    [recordId, visitId, staffId],
  );

  const codesByRequest = new Map();
  for (const item of pendingItems) {
    if (!isLabCatalogItemSatisfied(item.result_columns, mergedResult, subtypeTable)) continue;
    const reqId = String(item.lab_request_id);
    if (!codesByRequest.has(reqId)) codesByRequest.set(reqId, []);
    const list = codesByRequest.get(reqId);
    if (!list.includes(item.code)) list.push(item.code);
  }

  let totalFulfilled = 0;
  for (const [labRequestId, codes] of codesByRequest.entries()) {
    totalFulfilled += await linkLabResult(client, { labRequestId, resultId, codes });
  }
  return totalFulfilled;
}

async function listActiveStopInstructions(client, recordId) {
  const { rows } = await client.query(
    `SELECT c.thuoc_can_ngung,
            c.ngung_tu_ngay::text AS ngung_tu_ngay,
            c.thoi_gian_ngung_ngay,
            c.muc_dich,
            c.muc_dich_khac_ghi_ro
     FROM public.chidanngungthuoc c
     JOIN public.donthuoc d ON d.ma_don_thuoc = c.ma_don_thuoc
     WHERE d.ma_ho_so = $1 AND d.trang_thai_don = 'DANG_DIEU_TRI'
     ORDER BY c.ma_chi_dan_ngung ASC`,
    [recordId],
  );
  return rows;
}

async function publishFollowUpNotification(client, { patientId, recordId, visitId, followUpDate }) {
  const stopRows = await listActiveStopInstructions(client, recordId);
  const stopText = stopRows
    .map((item) => {
      const daysPart = item.thoi_gian_ngung_ngay != null ? ` (ngừng trước ${item.thoi_gian_ngung_ngay} ngày)` : '';
      return `${item.thuoc_can_ngung}${daysPart}`;
    })
    .join('; ');
  const content = stopText
    ? `Ngày hẹn tái khám: ${followUpDate}. Lưu ý ngừng thuốc: ${stopText}`
    : `Ngày hẹn tái khám: ${followUpDate}`;
  const data = {
    medical_record_id: String(recordId),
    visit_id: String(visitId),
    follow_up_date: followUpDate,
    ...(stopRows.length ? { stop_instructions: stopRows } : {}),
  };
  return publishPatientNotificationSafely(client, {
    patientId,
    type: 'NHAC_TAI_KHAM',
    title: 'Lịch hẹn tái khám mới',
    content,
    data,
  });
}

async function hasDiaryReminderToday(client, patientId, recordId) {
  const { rows } = await client.query(
    `SELECT tb.ma_thong_bao::text AS id
     /* check_diary_reminder_today */
     FROM public.thongbao tb
     JOIN public.taikhoan tk ON tk.ma_tai_khoan = tb.ma_tai_khoan
     WHERE tk.ma_nguoi = $1
       AND tb.ma_loai_thong_bao = 'NHAC_NHAT_KY'
       AND tb.du_lieu->>'medical_record_id' = $2
       AND (tb.thoi_diem_tao AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
     LIMIT 1`,
    [String(patientId), String(recordId)],
  );
  return Boolean(rows[0]);
}

module.exports = {
  findRecordPatientId,
  lockPatientForWorkspace,
  upsertVitals,
  syncChronicWhealLesions,
  syncAcuteLesions,
  upsertUasAssessment,
  deleteUasAssessment,
  upsertProms,
  deleteProms,
  upsertProvocationSession,
  upsertLabResult,
  isLabCatalogItemSatisfied,
  fulfillPendingLabOrders,
  listActiveStopInstructions,
  publishFollowUpNotification,
  hasDiaryReminderToday,
};
