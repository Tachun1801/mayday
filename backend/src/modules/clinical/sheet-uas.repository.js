// SQL for the slide-6 adapter. Takes a pool or transaction client. Inserts reuse insertDailyScore from uas.repository.js.
const COLUMNS = `ma_benh_nhan::text AS patient_id, ma_ho_so_man::text AS medical_record_id, ngay_cham_diem::text AS score_date,
  diem_ngua_iss, diem_san_phu_hss, diem_uas_ngay, thoi_diem_cap_nhat AS updated_at`;

async function findActiveChronicRecord(db, patientId) {
  const { rows } = await db.query(`SELECT h.ma_ho_so::text AS id FROM public.hosobenhan h
    WHERE h.ma_benh_nhan = $1 AND h.loai_benh_an = 'MAN' AND h.trang_thai IN ('draft', 'in_progress')
    ORDER BY h.ma_ho_so DESC LIMIT 1`, [patientId]);
  return rows[0] || null;
}

// Unlocked lookup used only to tell "missing" (4001) from "someone else's" (3106); lockPatientRecord filters by owner and cannot.
async function findRecordOwner(db, recordId) {
  return (await db.query(`SELECT h.ma_benh_nhan::text AS patient_id, h.loai_benh_an AS kind, h.trang_thai AS status
    FROM public.hosobenhan h WHERE h.ma_ho_so = $1`, [recordId])).rows[0] || null;
}

async function findScore(db, scoreId) {
  return (await db.query(`SELECT ${COLUMNS} FROM public.nhatkyuashangngay WHERE ma_nhat_ky_uas = $1`, [scoreId])).rows[0] || null;
}

async function listScores(db, patientId) {
  return (await db.query(`SELECT ${COLUMNS} FROM public.nhatkyuashangngay WHERE ma_benh_nhan = $1
    ORDER BY ngay_cham_diem DESC, ma_nhat_ky_uas DESC LIMIT 1000`, [patientId])).rows;
}

async function listScoresInRange(db, patientId, startDate, endDate) {
  return (await db.query(`SELECT ngay_cham_diem::text AS score_date, diem_uas_ngay
    FROM public.nhatkyuashangngay
    WHERE ma_benh_nhan = $1 AND ngay_cham_diem >= $2::date AND ngay_cham_diem <= $3::date AND trang_thai_ngay = 'HOP_LE'
    ORDER BY ngay_cham_diem ASC`, [patientId, startDate, endDate])).rows;
}

module.exports = { findActiveChronicRecord, findRecordOwner, findScore, listScores, listScoresInRange };
