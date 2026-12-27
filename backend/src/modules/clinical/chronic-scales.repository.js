async function insertProms(client, visitId, input) {
  const { rows } = await client.query(
    `INSERT INTO public.ketquaproms
      (ma_phien_kham_man, uct_diem, aect_diem, act_diem_legacy, dlqi_diem, cu_q2ol_diem)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING ma_ket_qua_proms::text AS prom_id, ma_phien_kham_man::text AS visit_id`,
    [visitId, input.uct_diem, input.aect_diem, input.act_diem_legacy, input.dlqi_diem, input.cu_q2ol_diem],
  );
  return rows[0];
}

async function insertDailyAas(client, recordId, patientId, input) {
  const { rows } = await client.query(
    `INSERT INTO public.nhatkyaashangngay
      (ma_ho_so_man, ma_benh_nhan, ngay_theo_doi, co_dot_sung_phu, thoi_diem_xuat_hien,
       muc_kho_chiu, han_che_hoat_dong, anh_huong_ngoai_hinh, do_nang_tong_the)
      VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9)
      RETURNING ma_nhat_ky_aas::text AS id,
        ngay_theo_doi::text AS ngay_theo_doi,
        co_dot_sung_phu,
        diem_aas_ngay`,
    [
      recordId,
      patientId,
      input.ngay_theo_doi,
      input.co_dot_sung_phu,
      input.thoi_diem_xuat_hien,
      input.muc_kho_chiu,
      input.han_che_hoat_dong,
      input.anh_huong_ngoai_hinh,
      input.do_nang_tong_the,
    ],
  );
  return rows[0];
}

async function listProvocationTypes(pool, paging) {
  const { rows: countRows } = await pool.query('SELECT count(*)::text AS total FROM public.loainghiemphap');
  const { rows } = await pool.query(
    `SELECT l.ma_nghiem_phap,
        l.ten_nghiem_phap,
        l.phuong_phap_thuc_hien,
        l.thoi_gian_chuan::text AS thoi_gian_chuan,
        l.la_can_nguyen_khac
      FROM public.loainghiemphap l
      ORDER BY l.ma_nghiem_phap ASC
      LIMIT $1 OFFSET $2`,
    [paging.limit, paging.offset],
  );
  return { items: rows, total: Number(countRows[0]?.total || 0), page: paging.page, limit: paging.limit };
}

async function findProvocationTypesByIds(client, typeIds) {
  const { rows } = await client.query(
    `SELECT l.ma_nghiem_phap::text AS id, l.la_can_nguyen_khac
      FROM public.loainghiemphap l
      WHERE l.ma_nghiem_phap = ANY($1::bigint[])
      FOR SHARE OF l`,
    [typeIds],
  );
  return rows;
}

async function insertProvocationSession(client, visitId, input) {
  const { rows } = await client.query(
    `INSERT INTO public.phiennghiemphapkichthich
      (ma_phien_kham, ngung_khang_histamine, thoi_gian_ngung_histamine, ngung_corticoid, thoi_gian_ngung_corticoid)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING ma_phien_nghiem_phap::text AS provocation_id`,
    [
      visitId,
      input.ngung_khang_histamine,
      input.thoi_gian_ngung_histamine,
      input.ngung_corticoid,
      input.thoi_gian_ngung_corticoid,
    ],
  );
  const provocationId = rows[0].provocation_id;
  for (const item of input.items) {
    await client.query(
      `INSERT INTO public.chitietketquanghiemphap
        (ma_phien_nghiem_phap, loai_nghiem_phap, ket_qua, nguong_gia_tri_so, nguong_gia_tri_chu,
         don_vi_do, diem_ngua_nrs, diem_bong_rat_nrs, diem_dau_nrs, can_nguyen_khac_ten, la_can_nguyen_khac)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        provocationId,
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
  return { provocation_id: provocationId };
}

async function insertRedFlagScreening(client, patientId, input) {
  const cols = [
    'ma_benh_nhan',
    'phien_ban_bo_cau_hoi',
    'co_kho_tho_kho_khe_nghen_hong',
    'co_chong_mat_tuc_nguc_sap_ngat',
    'co_sung_moi_luoi_co_hong',
    'co_dau_bung_non_lien_tuc',
    'xac_nhan_muon_goi_cap_cuu',
    'da_nhan_nut_goi_cap_cuu',
    'so_dien_thoai_cap_cuu',
    'thoi_diem_nhan_nut_goi',
  ];
  const values = [
    patientId,
    'APP_GD1_V1',
    input.co_kho_tho_kho_khe_nghen_hong,
    input.co_chong_mat_tuc_nguc_sap_ngat,
    input.co_sung_moi_luoi_co_hong,
    input.co_dau_bung_non_lien_tuc,
    input.xac_nhan_muon_goi_cap_cuu,
    input.da_nhan_nut_goi_cap_cuu,
    input.so_dien_thoai_cap_cuu,
    input.thoi_diem_nhan_nut_goi,
  ];
  if (input.ma_phien_ung_dung !== null) {
    cols.push('ma_phien_ung_dung');
    values.push(input.ma_phien_ung_dung);
  }
  const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
  const conflictClause = input.ma_phien_ung_dung !== null ? ' ON CONFLICT (ma_phien_ung_dung) DO NOTHING' : '';
  const { rows } = await client.query(
    `INSERT INTO public.sanglocbaodongdo (${cols.join(', ')})
      VALUES (${placeholders})${conflictClause}
      RETURNING ma_luot_sang_loc::text AS id,
        ma_phien_ung_dung::text AS ma_phien_ung_dung,
        phien_ban_bo_cau_hoi,
        co_nguy_co_phan_ve,
        ket_qua_dieu_huong,
        thoi_diem_hoan_tat`,
    values,
  );
  return rows[0] || null;
}

async function findRedFlagScreeningBySession(client, patientId, sessionUuid) {
  const { rows } = await client.query(
    `SELECT ma_luot_sang_loc::text AS id,
        ma_phien_ung_dung::text AS ma_phien_ung_dung,
        phien_ban_bo_cau_hoi,
        co_kho_tho_kho_khe_nghen_hong,
        co_chong_mat_tuc_nguc_sap_ngat,
        co_sung_moi_luoi_co_hong,
        co_dau_bung_non_lien_tuc,
        xac_nhan_muon_goi_cap_cuu,
        da_nhan_nut_goi_cap_cuu,
        co_nguy_co_phan_ve,
        ket_qua_dieu_huong,
        thoi_diem_hoan_tat
      FROM public.sanglocbaodongdo
      WHERE ma_benh_nhan = $1 AND ma_phien_ung_dung = $2
      LIMIT 1`,
    [patientId, sessionUuid],
  );
  return rows[0] || null;
}

async function listPatientRedFlagScreenings(pool, patientId, paging) {
  const { rows: countRows } = await pool.query(
    'SELECT count(*)::text AS total FROM public.sanglocbaodongdo s WHERE s.ma_benh_nhan = $1',
    [patientId],
  );
  const { rows } = await pool.query(
    `SELECT s.ma_luot_sang_loc,
        s.ma_phien_ung_dung::text AS ma_phien_ung_dung,
        s.phien_ban_bo_cau_hoi,
        s.co_kho_tho_kho_khe_nghen_hong,
        s.co_chong_mat_tuc_nguc_sap_ngat,
        s.co_sung_moi_luoi_co_hong,
        s.co_dau_bung_non_lien_tuc,
        s.co_nguy_co_phan_ve,
        s.ket_qua_dieu_huong,
        s.xac_nhan_muon_goi_cap_cuu,
        s.da_nhan_nut_goi_cap_cuu,
        s.so_dien_thoai_cap_cuu,
        s.thoi_diem_nhan_nut_goi,
        s.thoi_diem_hoan_tat
      FROM public.sanglocbaodongdo s
      WHERE s.ma_benh_nhan = $1
      ORDER BY s.thoi_diem_hoan_tat DESC, s.ma_luot_sang_loc DESC
      LIMIT $2 OFFSET $3`,
    [patientId, paging.limit, paging.offset],
  );
  return { items: rows, total: Number(countRows[0]?.total || 0), page: paging.page, limit: paging.limit };
}

async function hasUasAssessmentForVisit(client, visitId) {
  const { rows } = await client.query(
    'SELECT EXISTS (SELECT 1 FROM public.danhgiamucdohoatdongbenh WHERE ma_phien_kham_man = $1) AS exists',
    [visitId],
  );
  return rows[0]?.exists === true;
}

async function insertUasAssessment(client, visitId, assessorId, input) {
  const { rows } = await client.query(
    `INSERT INTO public.danhgiamucdohoatdongbenh
      (ma_phien_kham_man, du_du_lieu_7_ngay, ma_nguoi_danh_gia,
       hss7_san_phu_khong_dung_thuoc, hss7_san_phu_dung_thuoc_deu, hss7_san_phu_dung_thuoc_khong_deu,
       iss7_ngua_khong_dung_thuoc, iss7_ngua_dung_thuoc_deu, iss7_ngua_dung_thuoc_khong_deu,
       uas7_tong_khong_dung_thuoc, uas7_tong_dung_thuoc_deu, uas7_tong_dung_thuoc_khong_deu,
       ghi_chu)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING ma_danh_gia_hoat_dong::text AS assessment_id, ma_phien_kham_man::text AS visit_id`,
    [
      visitId,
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
  return rows[0];
}

module.exports = {
  insertProms,
  hasUasAssessmentForVisit,
  insertUasAssessment,
  insertDailyAas,
  listProvocationTypes,
  findProvocationTypesByIds,
  insertProvocationSession,
  insertRedFlagScreening,
  findRedFlagScreeningBySession,
  listPatientRedFlagScreenings,
};
