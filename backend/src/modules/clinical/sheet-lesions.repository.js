// SQL for the slide-9 adapter over dottonthuongda / vitritonthuong / anhchuptonthuong. Takes a pool or transaction client.
// Inserts, location/attachment lookups reuse lesion-write.repository.js. vitritonthuong has no update trigger, so its updates set thoi_diem_cap_nhat.
const legacy = require('./lesion-write.repository');

const TABLES = { episode: ['dottonthuongda', 'ma_dot_ton_thuong_da'], location: ['vitritonthuong', 'ma_vi_tri_ton_thuong'], photo: ['anhchuptonthuong', 'ma_anh'] };
const EPISODE = `SELECT e.ma_dot_ton_thuong_da::text AS episode_id, e.ma_ho_so_man::text AS medical_record_id, e.ma_benh_nhan::text AS patient_id, e.ten_dot_ton_thuong_da AS name,
  e.thoi_diem_xuat_hien AS occurred_at, e.ten_thuoc_dung_gan_thoi_diem_xuat_hien AS medication_name, e.thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
  e.don_vi_thoi_gian AS medication_unit, e.chi_tiet_dot_ton_thuong AS description, e.thoi_diem_tao AS created_at, e.thoi_diem_cap_nhat AS updated_at FROM public.dottonthuongda e`;
const LOCATION = `SELECT l.ma_vi_tri_ton_thuong::text AS lesion_location_id, l.ma_dot_ton_thuong_da::text AS episode_id, l.vi_tri_co_the AS body_part, l.thoi_diem_xuat_hien AS occurred_at,
  l.ten_thuoc_lien_quan AS medication_name, l.thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago, l.don_vi_thoi_gian AS medication_unit,
  l.thoi_diem_tao AS created_at, l.thoi_diem_cap_nhat AS updated_at FROM public.vitritonthuong l`;
const PHOTO = `SELECT a.ma_anh::text AS photo_id, a.ma_dot_ton_thuong_da::text AS episode_id, a.ma_vi_tri_ton_thuong::text AS location_id, a.ma_tep_dinh_kem::text AS attachment_id,
  a.thoi_diem_chup AS taken_at, a.moc_tien_trien AS milestone, a.diem_ngua_nrs AS itch_score, a.diem_dau_nrs AS pain_score, a.diem_bong_rat_nrs AS burn_score,
  a.so_luong_not_san AS hives_count, a.chi_so_auas_cuc_bo AS local_auas, a.thoi_diem_tao AS created_at, a.thoi_diem_cap_nhat AS updated_at, t.ma_ho_so::text AS record_id
  FROM public.anhchuptonthuong a JOIN public.tepdinhkem t ON t.ma_tep_dinh_kem = a.ma_tep_dinh_kem`;

const one = async (db, sql, values) => (await db.query(sql, values)).rows[0] || null;

// ---- access context: who owns the thing and which record guards it ----
const recordForCreate = (db, recordId) => one(db, `SELECT h.ma_ho_so::text AS id, h.ma_benh_nhan::text AS patient_id, h.loai_benh_an AS kind, h.trang_thai AS status
  FROM public.hosobenhan h WHERE h.ma_ho_so = $1`, [recordId]);
const lockRecord = (client, recordId) => one(client, 'SELECT h.trang_thai AS status FROM public.hosobenhan h WHERE h.ma_ho_so = $1 FOR UPDATE OF h', [recordId]);
const staffHasVisit = async (db, recordId, staffId) => (await db.query('SELECT 1 FROM public.phienkham WHERE ma_ho_so = $1 AND ma_bac_si = $2 LIMIT 1', [recordId, staffId])).rows.length > 0;
const episodeContext = (db, id) => one(db, 'SELECT e.ma_dot_ton_thuong_da::text AS episode_id, e.ma_benh_nhan::text AS patient_id, e.ma_ho_so_man::text AS record_id FROM public.dottonthuongda e WHERE e.ma_dot_ton_thuong_da = $1', [id]);
const locationContext = (db, id) => one(db, `SELECT l.ma_vi_tri_ton_thuong::text AS location_id, l.ma_dot_ton_thuong_da::text AS episode_id, e.ma_benh_nhan::text AS patient_id, e.ma_ho_so_man::text AS record_id
  FROM public.vitritonthuong l JOIN public.dottonthuongda e ON e.ma_dot_ton_thuong_da = l.ma_dot_ton_thuong_da WHERE l.ma_vi_tri_ton_thuong = $1`, [id]);
// A photo is guarded by its attachment's record (tepdinhkem.ma_ho_so is NOT NULL); its episode link is nullable.
const photoContext = (db, id) => one(db, `SELECT a.ma_anh::text AS photo_id, a.ma_dot_ton_thuong_da::text AS episode_id, h.ma_benh_nhan::text AS patient_id, h.ma_ho_so::text AS record_id
  FROM public.anhchuptonthuong a JOIN public.tepdinhkem t ON t.ma_tep_dinh_kem = a.ma_tep_dinh_kem JOIN public.hosobenhan h ON h.ma_ho_so = t.ma_ho_so WHERE a.ma_anh = $1`, [id]);

// ---- reads ----
const readEpisode = (db, id) => one(db, `${EPISODE} WHERE e.ma_dot_ton_thuong_da = $1`, [id]);
const readLocation = (db, id) => one(db, `${LOCATION} WHERE l.ma_vi_tri_ton_thuong = $1`, [id]);
const readPhoto = (db, id) => one(db, `${PHOTO} WHERE a.ma_anh = $1`, [id]);
const activeChronicRecord = (db, patientId) => one(db, `SELECT h.ma_ho_so::text AS id FROM public.hosobenhan h
  WHERE h.ma_benh_nhan = $1 AND h.loai_benh_an = 'MAN' AND h.trang_thai IN ('draft', 'in_progress', 'completed') LIMIT 1`, [patientId]);
async function listEpisodesOfPatient(db, patientId, recordId) {
  const values = [patientId];
  if (recordId) values.push(recordId);
  return (await db.query(`${EPISODE} WHERE e.ma_benh_nhan = $1${recordId ? ' AND e.ma_ho_so_man = $2' : ''} ORDER BY e.ma_dot_ton_thuong_da DESC LIMIT 1000`, values)).rows;
}
const listEpisodesOfRecord = async (db, recordId) => (await db.query(`${EPISODE} WHERE e.ma_ho_so_man = $1 ORDER BY e.ma_dot_ton_thuong_da DESC LIMIT 1000`, [recordId])).rows;
const listLocationsOfEpisode = async (db, episodeId) => (await db.query(`${LOCATION} WHERE l.ma_dot_ton_thuong_da = $1 ORDER BY l.ma_vi_tri_ton_thuong`, [episodeId])).rows;
const listPhotosOfLocation = async (db, locationId) => (await db.query(`${PHOTO} WHERE a.ma_vi_tri_ton_thuong = $1 ORDER BY a.thoi_diem_chup DESC, a.ma_anh DESC LIMIT 1000`, [locationId])).rows;

// ---- writes ----
async function update(client, kind, id, values) {
  const [table, key] = TABLES[kind], columns = Object.keys(values);
  const extra = kind === 'location' ? ', thoi_diem_cap_nhat = CURRENT_TIMESTAMP' : '';
  const { rowCount } = await client.query(`UPDATE public.${table} SET ${columns.map((column, i) => `${column} = $${i + 1}`).join(', ')}${extra} WHERE ${key} = $${columns.length + 1}`, [...columns.map((c) => values[c]), id]);
  return rowCount;
}
async function remove(client, kind, id) {
  const [table, key] = TABLES[kind];
  return (await client.query(`DELETE FROM public.${table} WHERE ${key} = $1`, [id])).rowCount;
}

module.exports = {
  insert: legacy.insert, locationInEpisode: legacy.location, attachmentInRecord: legacy.attachment,
  recordForCreate, lockRecord, staffHasVisit, episodeContext, locationContext, photoContext,
  readEpisode, readLocation, readPhoto, activeChronicRecord, listEpisodesOfPatient, listEpisodesOfRecord, listLocationsOfEpisode, listPhotosOfLocation, update, remove,
};
