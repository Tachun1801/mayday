// SQL for the slide-7 prescription adapter. Inserts reuse insertPrescription/lockVisit from clinical-write.repository.js.
async function findRecord(db, recordId) {
  return (await db.query('SELECT h.ma_ho_so::text AS id, h.trang_thai AS status FROM public.hosobenhan h WHERE h.ma_ho_so = $1', [recordId])).rows[0] || null;
}

async function lockRecord(client, recordId) {
  return (await client.query('SELECT h.ma_ho_so::text AS id, h.ma_benh_nhan::text AS patient_id, h.trang_thai AS status FROM public.hosobenhan h WHERE h.ma_ho_so = $1 FOR UPDATE OF h', [recordId])).rows[0] || null;
}

// The doctor's most recent visit on the record; donthuoc.ma_phien_kham is NOT NULL and the Sheet has no visit field.
async function latestVisitOf(client, recordId, staffId) {
  return (await client.query(`SELECT v.ma_phien_kham::text AS id, v.ma_bac_si::text AS doctor_id FROM public.phienkham v
    WHERE v.ma_ho_so = $1 AND v.ma_bac_si = $2 ORDER BY v.lan_kham_thu DESC, v.ma_phien_kham DESC LIMIT 1`, [recordId, staffId])).rows[0] || null;
}

async function readPrescription(db, prescriptionId) {
  const header = (await db.query(`SELECT d.ma_don_thuoc::text AS prescription_id, d.ma_ho_so::text AS medical_record_id, v.ma_bac_si::text AS created_by,
    d.ghi_chu_dieu_tri AS note, d.thoi_diem_tao AS created_at FROM public.donthuoc d JOIN public.phienkham v ON v.ma_phien_kham = d.ma_phien_kham
    WHERE d.ma_don_thuoc = $1`, [prescriptionId])).rows[0];
  if (!header) return null;
  const items = (await db.query(`SELECT ma_chi_tiet_don_thuoc::text AS prescription_item_id, ten_thuoc_bo_sung AS medicine_name,
    lieu_dung AS dosage, thoi_gian_dung AS duration FROM public.chitietdonthuoc WHERE ma_don_thuoc = $1 ORDER BY ma_chi_tiet_don_thuoc`, [prescriptionId])).rows;
  return { ...header, items };
}

module.exports = { findRecord, lockRecord, latestVisitOf, readPrescription };
