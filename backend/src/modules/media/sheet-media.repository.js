// SQL for the slide-8 adapter over tepdinhkem. Takes a pool or transaction client. Staff reads reuse recordScope from the clinical record-access helper.
const { recordScope } = require('../clinical/record-access');

async function accountExists(db, accountId) {
  return (await db.query('SELECT 1 FROM public.taikhoan WHERE ma_tai_khoan = $1', [accountId])).rows.length > 0;
}

async function listUserAttachments(db, principal, userId) {
  const values = [userId], where = recordScope(principal, values);
  return (await db.query(`SELECT t.ma_tep_dinh_kem::text AS id, t.ma_ho_so::text AS medical_record_id, t.dinh_dang_tep AS file_type,
    t.phan_loai_muc_dich AS category, t.mo_ta_tep AS description, t.thoi_diem_tao AS created_at
    FROM public.tepdinhkem t JOIN public.hosobenhan h ON h.ma_ho_so = t.ma_ho_so
    WHERE t.ma_tai_khoan = $1 AND ${where} ORDER BY t.ma_tep_dinh_kem DESC LIMIT 1000`, values)).rows;
}

async function lockAttachment(client, attachmentId) {
  return (await client.query(`SELECT t.ma_tep_dinh_kem::text AS id, t.ma_tai_khoan::text AS uploader_id, t.duong_dan_luu_tru AS locator, h.trang_thai AS record_status
    FROM public.tepdinhkem t JOIN public.hosobenhan h ON h.ma_ho_so = t.ma_ho_so
    WHERE t.ma_tep_dinh_kem = $1 FOR UPDATE OF h, t`, [attachmentId])).rows[0] || null;
}

async function deleteAttachment(client, attachmentId) {
  await client.query('DELETE FROM public.tepdinhkem WHERE ma_tep_dinh_kem = $1', [attachmentId]);
}

async function findUploaded(db, attachmentId) {
  const { rows } = await db.query(`SELECT t.ma_tep_dinh_kem::text AS id, t.ma_tai_khoan::text AS user_id, t.ma_ho_so::text AS medical_record_id,
    t.ten_tep_goc AS file_name, t.dinh_dang_tep AS file_type, t.phan_loai_muc_dich AS category, t.mo_ta_tep AS description,
    t.thoi_diem_tao AS created_at FROM public.tepdinhkem t WHERE t.ma_tep_dinh_kem = $1`, [attachmentId]);
  return rows[0] || null;
}

async function findAttachmentForView(db, attachmentId) {
  const { rows } = await db.query(`SELECT t.ma_tep_dinh_kem::text AS id, t.ma_ho_so::text AS record_id,
    h.ma_benh_nhan::text AS patient_id, t.duong_dan_luu_tru AS locator
    FROM public.tepdinhkem t JOIN public.hosobenhan h ON h.ma_ho_so = t.ma_ho_so
    WHERE t.ma_tep_dinh_kem = $1`, [attachmentId]);
  return rows[0] || null;
}

module.exports = { findUploaded, findAttachmentForView, accountExists, listUserAttachments, lockAttachment, deleteAttachment };
