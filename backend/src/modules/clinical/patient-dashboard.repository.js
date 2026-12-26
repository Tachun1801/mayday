async function findActiveManRecordId(client, patientId) {
  const { rows } = await client.query(
    `SELECT ma_ho_so::text AS ma_ho_so
     FROM public.hosobenhan
     WHERE ma_benh_nhan = $1
       AND loai_benh_an = 'MAN'
       AND trang_thai IN ('draft', 'in_progress')
     ORDER BY ma_ho_so DESC
     LIMIT 1`,
    [patientId],
  );
  return rows[0]?.ma_ho_so ? String(rows[0].ma_ho_so) : null;
}

async function listPatientRecordsSummary(client, patientId, todayDate) {
  const { rows } = await client.query(
    `SELECT h.ma_ho_so::text AS ma_ho_so,
            h.loai_benh_an,
            h.trang_thai,
            h.thoi_diem_kham_lan_dau AS thoi_diem_tao,
            (SELECT MAX(v.ngay_kham)::text FROM public.phienkham v WHERE v.ma_ho_so = h.ma_ho_so) AS latest_visit_date,
            (SELECT MIN(v.ngay_hen_tai_kham)::text
             FROM public.phienkham v
             WHERE v.ma_ho_so = h.ma_ho_so AND v.ngay_hen_tai_kham IS NOT NULL AND v.ngay_hen_tai_kham >= $2::date) AS next_follow_up_date
     FROM public.hosobenhan h
     WHERE h.ma_benh_nhan = $1 AND h.trang_thai <> 'cancelled'
     ORDER BY h.ma_ho_so DESC
     LIMIT 20`,
    [patientId, todayDate],
  );
  return rows;
}

async function readTodayUasEntry(client, patientId, todayDate) {
  const { rows } = await client.query(
    `SELECT ma_nhat_ky_uas::text AS id,
            ma_ho_so_man::text AS ma_ho_so_man,
            ma_chu_ky::text AS ma_chu_ky,
            diem_san_phu_hss,
            diem_ngua_iss,
            diem_uas_ngay,
            trang_thai_dung_thuoc
     FROM public.nhatkyuashangngay
     WHERE ma_benh_nhan = $1 AND ngay_cham_diem = $2::date
     LIMIT 1`,
    [patientId, todayDate],
  );
  return rows[0] || null;
}

async function readActiveUasCycle(client, patientId, todayDate) {
  const { rows } = await client.query(
    `SELECT c.ma_chu_ky::text AS cycle_id,
            c.ngay_bat_dau::text AS ngay_bat_dau,
            c.ngay_ket_thuc::text AS ngay_ket_thuc,
            c.trang_thai_chu_ky,
            c.so_ngay_hop_le AS days_recorded
     FROM public.v_chukytheodoiuas7 c
     WHERE c.ma_benh_nhan = $1
       AND (
         c.trang_thai_chu_ky = 'DANG_THEO_DOI'
         AND ($2::date BETWEEN c.ngay_bat_dau AND c.ngay_ket_thuc)
       )
     ORDER BY c.ngay_bat_dau DESC, c.ma_chu_ky DESC
     LIMIT 1`,
    [patientId, todayDate],
  );
  const cycle = rows[0];
  if (!cycle) return null;
  const { rows: dayRows } = await client.query(
    `SELECT ngay_cham_diem::text AS ngay_cham_diem, diem_uas_ngay
     FROM public.nhatkyuashangngay
     WHERE ma_benh_nhan = $1 AND ma_chu_ky = $2 AND trang_thai_ngay = 'HOP_LE'
     ORDER BY ngay_cham_diem ASC`,
    [patientId, cycle.cycle_id],
  );
  return {
    cycle_id: cycle.cycle_id,
    ngay_bat_dau: cycle.ngay_bat_dau,
    ngay_ket_thuc: cycle.ngay_ket_thuc,
    trang_thai_chu_ky: cycle.trang_thai_chu_ky,
    days_recorded: Number(cycle.days_recorded || 0),
    recorded_days: dayRows,
  };
}

async function readTodayAasEntry(client, patientId, todayDate) {
  const { rows } = await client.query(
    `SELECT ma_nhat_ky_aas::text AS id,
            ma_ho_so_man::text AS ma_ho_so_man,
            co_dot_sung_phu,
            diem_aas_ngay
     FROM public.nhatkyaashangngay
     WHERE ma_benh_nhan = $1 AND ngay_theo_doi = $2::date
     LIMIT 1`,
    [patientId, todayDate],
  );
  return rows[0] || null;
}

async function listUpcomingFollowUps(client, patientId, todayDate) {
  const { rows } = await client.query(
    `SELECT h.ma_ho_so::text AS record_id,
            v.ma_phien_kham::text AS visit_id,
            h.loai_benh_an,
            v.ngay_hen_tai_kham::text AS ngay_hen_tai_kham,
            doc_n.ho_ten AS doctor_name
     FROM public.phienkham v
     JOIN public.hosobenhan h ON h.ma_ho_so = v.ma_ho_so
     LEFT JOIN public.nguoi doc_n ON doc_n.ma_nguoi = v.ma_bac_si
     WHERE h.ma_benh_nhan = $1
       AND h.trang_thai <> 'cancelled'
       AND v.ngay_hen_tai_kham >= $2::date
     ORDER BY v.ngay_hen_tai_kham ASC, v.ma_phien_kham DESC
     LIMIT 10`,
    [patientId, todayDate],
  );
  if (!rows.length) return [];
  const recordIds = [...new Set(rows.map((r) => r.record_id))];
  const { rows: stopRows } = await client.query(
    `SELECT d.ma_ho_so::text AS record_id,
            c.thuoc_can_ngung,
            c.ngung_tu_ngay::text AS ngung_tu_ngay,
            c.thoi_gian_ngung_ngay,
            c.muc_dich,
            c.muc_dich_khac_ghi_ro
     FROM public.chidanngungthuoc c
     JOIN public.donthuoc d ON d.ma_don_thuoc = c.ma_don_thuoc
     WHERE d.ma_ho_so = ANY($1::bigint[])
       AND d.trang_thai_don = 'DANG_DIEU_TRI'
     ORDER BY c.ma_chi_dan_ngung ASC`,
    [recordIds],
  );
  const todayMs = Date.parse(`${todayDate}T00:00:00.000Z`);
  return rows.map((row) => {
    const targetMs = Date.parse(`${row.ngay_hen_tai_kham}T00:00:00.000Z`);
    const daysUntil = Number.isFinite(targetMs) && Number.isFinite(todayMs)
      ? Math.max(0, Math.round((targetMs - todayMs) / 86400000))
      : null;
    return {
      ...row,
      days_until: daysUntil,
      stop_instructions: stopRows.filter((s) => String(s.record_id) === String(row.record_id)),
    };
  });
}

async function countUnreadNotifications(client, accountId) {
  if (!accountId) return 0;
  const { rows } = await client.query(
    `SELECT count(*)::text AS unread_count
     FROM public.thongbao
     WHERE ma_tai_khoan = $1 AND thoi_diem_doc IS NULL AND thoi_diem_xoa IS NULL`,
    [String(accountId)],
  );
  return Number(rows[0]?.unread_count || 0);
}

module.exports = {
  findActiveManRecordId,
  listPatientRecordsSummary,
  readTodayUasEntry,
  readActiveUasCycle,
  readTodayAasEntry,
  listUpcomingFollowUps,
  countUnreadNotifications,
};
