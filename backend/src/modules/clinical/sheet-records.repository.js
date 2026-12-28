// SQL for the slide-5 adapter over hosobenhan/phienkham/nguoi/benhnhan. Functions take a pool or a transaction client.
// DB has no assigned_doctor/created_by/template/instructions/completed_at columns, so:
//   assigned_doctor_id = doctor of the first visit; instructions = latest visit dan_do;
//   created_at = first-exam time or first visit date. Status: draft without a visit = pending; draft with a visit = in_progress.
const { createConsultationTxRepositories } = require('./consultation.repository');
const { branchVisitExists } = require('./record-access');
const { nameMatchSql, escapeLike } = require('../../shared/name-search');

const VISIT = 'FROM public.phienkham v WHERE v.ma_ho_so = h.ma_ho_so';
const STATUS = `CASE WHEN h.trang_thai = 'draft' AND NOT EXISTS (SELECT 1 ${VISIT}) THEN 'pending'
  WHEN h.trang_thai = 'draft' THEN 'in_progress' ELSE h.trang_thai END`;
const RECORD = `SELECT h.ma_ho_so::text AS medical_record_id, h.ma_benh_nhan::text AS patient_id,
  (SELECT v.ma_bac_si::text ${VISIT} ORDER BY v.lan_kham_thu, v.ma_phien_kham LIMIT 1) AS assigned_doctor_id,
  (SELECT dn.ho_ten FROM public.phienkham v JOIN public.nguoi dn ON dn.ma_nguoi = v.ma_bac_si WHERE v.ma_ho_so = h.ma_ho_so ORDER BY v.lan_kham_thu, v.ma_phien_kham LIMIT 1) AS assigned_doctor_name,
  ${STATUS} AS status, h.loai_benh_an AS record_type,
  h.ma_mau_ban_dau::text AS template_id,
  (SELECT m.ten_mau FROM public.maubieu m WHERE m.ma_mau = h.ma_mau_ban_dau) AS template_name,
  n.ho_ten AS patient_name,
  (SELECT v.dan_do ${VISIT} AND v.dan_do IS NOT NULL ORDER BY v.lan_kham_thu DESC, v.ma_phien_kham DESC LIMIT 1) AS instructions,
  h.thoi_diem_kham_lan_dau,
  (SELECT v.ngay_kham::text ${VISIT} AND v.lan_kham_thu = 1) AS ngay_kham_lan_dau,
  COALESCE(h.thoi_diem_kham_lan_dau, (SELECT min(v.ngay_kham)::timestamptz ${VISIT})) AS created_at
  FROM public.hosobenhan h JOIN public.nguoi n ON n.ma_nguoi = h.ma_benh_nhan`;

async function searchPatients(db, { word, gender, minYear, maxYear, limit, offset, staffId, nurse = false }) {
  const values = [staffId];
  const where = [
    '(EXISTS (SELECT 1 FROM public.hosobenhan scope_h JOIN public.phienkham scope_v ON scope_v.ma_ho_so = scope_h.ma_ho_so WHERE scope_h.ma_benh_nhan = p.ma_benh_nhan AND scope_v.ma_bac_si = $1::bigint)'
      + (nurse ? ` OR EXISTS (SELECT 1 FROM public.hosobenhan nurse_h WHERE nurse_h.ma_benh_nhan = p.ma_benh_nhan AND ${branchVisitExists('nurse_h', '$1')})` : '') + ')',
  ];
  if (word) {
    // Name words match in any order ("Nam Tran" finds "Tran Van Nam"); the phone still matches the whole keyword.
    const nameSql = nameMatchSql('n.ho_ten', word, values);
    if (nameSql) {
      values.push(`%${escapeLike(word.trim())}%`);
      where.push(`(${nameSql} OR n.so_dien_thoai ILIKE $${values.length} ESCAPE '\\')`);
    }
  }
  if (gender === 'other') where.push('n.gioi_tinh IS NULL');
  else if (gender !== undefined) { values.push(gender === 'male' ? 'Nam' : 'Nu'); where.push(`n.gioi_tinh = $${values.length}`); }
  if (minYear) { values.push(minYear); where.push(`n.ngay_sinh >= make_date($${values.length}::int, 1, 1)`); }
  if (maxYear) { values.push(maxYear); where.push(`n.ngay_sinh < make_date($${values.length}::int + 1, 1, 1)`); }
  values.push(limit, offset);
  return (await db.query(`SELECT n.ma_nguoi::text AS user_id, n.ma_nguoi::text AS patient_id, n.ho_ten AS full_name, n.so_dien_thoai AS phone, n.gioi_tinh AS gender,
    EXTRACT(year FROM n.ngay_sinh)::int AS year_of_birth, count(*) OVER()::text AS total_records
    FROM public.benhnhan p JOIN public.nguoi n ON n.ma_nguoi = p.ma_benh_nhan WHERE ${where.join(' AND ')}
    ORDER BY n.ma_nguoi LIMIT $${values.length - 1} OFFSET $${values.length}`, values)).rows;
}

async function listRecords(db, { status, patientId, limit, offset, staffId, nurse = false }) {
  const values = [staffId], where = [];
  if (status !== undefined) { values.push(status); where.push(`r.status = $${values.length}`); }
  else where.push("r.status <> 'cancelled'");
  if (patientId !== undefined) { values.push(patientId); where.push(`r.patient_id = $${values.length}`); }
  values.push(limit, offset);
  return (await db.query(`SELECT r.* FROM (${RECORD} WHERE (EXISTS (SELECT 1 FROM public.phienkham scope_v WHERE scope_v.ma_ho_so = h.ma_ho_so AND scope_v.ma_bac_si = $1::bigint)${nurse ? ` OR ${branchVisitExists('h', '$1')}` : ''})) r ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY r.medical_record_id::bigint DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values)).rows;
}

async function recordsOfPatient(db, patientId, staffId = null, nurse = false) {
  if (staffId != null) {
    return (await db.query(
      `SELECT r.* FROM (${RECORD} WHERE h.ma_benh_nhan = $1 AND (EXISTS (SELECT 1 FROM public.phienkham scope_v WHERE scope_v.ma_ho_so = h.ma_ho_so AND scope_v.ma_bac_si = $2::bigint)${nurse ? ` OR ${branchVisitExists('h', '$2')}` : ''})) r WHERE r.status <> 'cancelled' ORDER BY r.created_at DESC NULLS LAST, r.medical_record_id::bigint DESC LIMIT 1000`,
      [patientId, staffId],
    )).rows;
  }
  return (await db.query(`SELECT r.* FROM (${RECORD}) r WHERE r.patient_id = $1 AND r.status <> 'cancelled' ORDER BY r.created_at DESC NULLS LAST, r.medical_record_id::bigint DESC LIMIT 1000`, [patientId])).rows;
}

async function readRecord(db, id) {
  return (await db.query(`${RECORD} WHERE h.ma_ho_so = $1`, [id])).rows[0] || null;
}

// has_visit is read in a separate statement: inside the FOR UPDATE select it would use the pre-lock snapshot and miss a visit
// inserted by a concurrent legacy accept (which never updates the hosobenhan row).
async function lockRecord(client, id) {
  const row = (await client.query(`SELECT h.ma_ho_so::text AS id, h.ma_benh_nhan::text AS patient_id, h.loai_benh_an AS kind,
    h.ma_mau_ban_dau::text AS initial_template_id,
    h.trang_thai AS status FROM public.hosobenhan h WHERE h.ma_ho_so = $1 FOR UPDATE OF h`, [id])).rows[0];
  if (!row) return null;
  return { ...row, has_visit: (await client.query('SELECT 1 FROM public.phienkham v WHERE v.ma_ho_so = $1 LIMIT 1', [id])).rows.length > 0 };
}

async function isAssigned(client, id, staffId) {
  return (await client.query('SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 LIMIT 1', [id, staffId])).rows.length > 0;
}

async function isAssignedToPatient(db, patientId, staffId) {
  return (await db.query(
    'SELECT 1 FROM public.hosobenhan h JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so WHERE h.ma_benh_nhan = $1 AND pk.ma_bac_si = $2 LIMIT 1',
    [patientId, staffId],
  )).rows.length > 0;
}

// Read-only branch scope for nurses: a doctor of the nurse's branch has a visit on the record / on any record of the patient.
async function isInBranchOfRecord(db, recordId, staffId) {
  return (await db.query(`SELECT 1 FROM public.hosobenhan h WHERE h.ma_ho_so = $1 AND ${branchVisitExists('h', '$2')} LIMIT 1`, [recordId, staffId])).rows.length > 0;
}
async function isInBranchOfPatient(db, patientId, staffId) {
  return (await db.query(`SELECT 1 FROM public.hosobenhan h WHERE h.ma_benh_nhan = $1 AND ${branchVisitExists('h', '$2')} LIMIT 1`, [patientId, staffId])).rows.length > 0;
}

async function createFirstVisit(client, { recordId, staffId, kind, initialTemplateId = null, roomId = null, date }) {
  const created = await createConsultationTxRepositories(client).visits.createInitial({
    recordId,
    staffId,
    kind,
    templateId: initialTemplateId,
    date,
    roomId,
  });
  await client.query("UPDATE public.hosobenhan SET trang_thai = 'in_progress', thoi_diem_kham_lan_dau = COALESCE(thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) WHERE ma_ho_so = $1", [recordId]);
  return created;
}

async function patientExists(client, patientId) {
  const { rows } = await client.query('SELECT ma_benh_nhan::text AS id FROM public.benhnhan WHERE ma_benh_nhan = $1', [patientId]);
  return rows.length > 0;
}

async function resolveBenhAnTemplate(client, templateRef) {
  const sql = templateRef.by === 'id'
    ? `SELECT ma_mau::text AS id, ma_code AS code, loai_mau AS type, ten_mau AS name,
         trang_thai AS status, pham_vi_chia_se AS visibility, ma_nguoi_tao::text AS created_by
       FROM public.maubieu WHERE ma_mau = $1`
    : `SELECT ma_mau::text AS id, ma_code AS code, loai_mau AS type, ten_mau AS name,
         trang_thai AS status, pham_vi_chia_se AS visibility, ma_nguoi_tao::text AS created_by
       FROM public.maubieu
       WHERE ma_code = $1 AND loai_mau = 'BENH_AN'
       ORDER BY (trang_thai = 'DANG_DUNG') DESC, phien_ban DESC LIMIT 1`;
  const { rows } = await client.query(sql, [templateRef.value]);
  return rows[0] || null;
}

async function insertCustomRecord(client, { patientId, templateId }) {
  const { rows } = await client.query(
    `INSERT INTO public.hosobenhan (ma_benh_nhan, loai_benh_an, ma_mau_ban_dau) VALUES ($1, $2, $3)
     RETURNING ma_ho_so::text AS id, ma_benh_nhan::text AS patient_id, loai_benh_an AS kind, trang_thai AS status`,
    [patientId, 'TUY_CHINH', templateId],
  );
  return rows[0];
}

async function insertStandardRecord(client, { patientId, kind }) {
  const { rows } = await client.query(
    `INSERT INTO public.hosobenhan (ma_benh_nhan, loai_benh_an) VALUES ($1, $2)
     RETURNING ma_ho_so::text AS id, ma_benh_nhan::text AS patient_id, loai_benh_an AS kind, trang_thai AS status`,
    [patientId, kind],
  );
  const subtype = kind === 'CAP' ? 'benhanmaydaycap' : 'benhanmaydayman';
  await client.query(`INSERT INTO public.${subtype} (ma_ho_so) VALUES ($1)`, [rows[0].id]);
  return rows[0];
}

async function findVisitFormId(client, recordId, visitId) {
  const { rows } = await client.query(
    'SELECT ma_phieu::text AS id FROM public.phieutraloi WHERE ma_ho_so = $1 AND ma_phien_kham = $2 ORDER BY ma_phieu DESC LIMIT 1',
    [recordId, visitId],
  );
  return rows[0]?.id || null;
}

async function setRecordStatus(client, id, status) {
  await client.query(`UPDATE public.hosobenhan SET trang_thai = $2, thoi_diem_kham_lan_dau = CASE WHEN trang_thai = 'draft'
    THEN COALESCE(thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) ELSE thoi_diem_kham_lan_dau END WHERE ma_ho_so = $1`, [id, status]);
}

async function setLatestInstructions(client, id, staffId, instructions) {
  await client.query(`UPDATE public.phienkham SET dan_do = $3 WHERE ma_phien_kham = (SELECT ma_phien_kham FROM public.phienkham
    WHERE ma_ho_so = $1 AND ma_bac_si = $2 ORDER BY lan_kham_thu DESC, ma_phien_kham DESC LIMIT 1)`, [id, staffId, instructions]);
}

async function cancelRecord(client, id, actorPersonId, reason = null) {
  const { rows } = await client.query('SELECT public.fn_huy_ho_so($1::bigint, $2::bigint, $3::text) AS cancelled', [id, actorPersonId, reason]);
  return rows[0]?.cancelled === true;
}

module.exports = {
  searchPatients,
  listRecords,
  recordsOfPatient,
  readRecord,
  lockRecord,
  isAssigned,
  isAssignedToPatient,
  isInBranchOfRecord,
  isInBranchOfPatient,
  createFirstVisit,
  patientExists,
  resolveBenhAnTemplate,
  insertCustomRecord,
  insertStandardRecord,
  findVisitFormId,
  setRecordStatus,
  setLatestInstructions,
  cancelRecord,
};
