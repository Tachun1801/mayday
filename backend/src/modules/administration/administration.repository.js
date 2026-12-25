const QUERIES = Object.freeze({
  accounts: {
    from: 'public.taikhoan a JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi JOIN public.nhanvien s ON s.ma_nhan_vien = a.ma_nguoi',
    columns: 'a.ma_tai_khoan::text AS account_id, a.ma_nguoi::text AS person_id, a.ten_dang_nhap AS username, n.ho_ten AS full_name, a.ma_vai_tro::text AS role_id, (SELECT vt.ten_vai_tro FROM public.vaitro vt WHERE vt.ma_vai_tro = a.ma_vai_tro) AS role_name, (SELECT vt.ten_hien_thi FROM public.vaitro vt WHERE vt.ma_vai_tro = a.ma_vai_tro) AS role_display_name, a.trang_thai_hoat_dong AS is_active, s.ma_chi_nhanh::text AS branch_id, (SELECT cn.ten_chi_nhanh FROM public.chinhanh cn WHERE cn.ma_chi_nhanh = s.ma_chi_nhanh) AS branch_name, s.ma_khoa_phong::text AS department_id, (SELECT kp.ten_khoa_phong FROM public.khoaphong kp WHERE kp.ma_khoa_phong = s.ma_khoa_phong) AS department_name, s.ma_phong_kham::text AS room_id, (SELECT pk.ten_phong_kham FROM public.phongkham pk WHERE pk.ma_phong_kham = s.ma_phong_kham) AS room_name',
    order: 'a.ma_tai_khoan',
  },
  roles: {
    from: 'public.vaitro',
    columns: 'ma_vai_tro::text, ten_vai_tro, ten_hien_thi, thoi_han_refresh_token::text AS thoi_han_refresh_token, han_tuyet_doi_phien::text AS han_tuyet_doi_phien, EXTRACT(EPOCH FROM thoi_han_refresh_token)::bigint AS refresh_ttl_seconds, EXTRACT(EPOCH FROM han_tuyet_doi_phien)::bigint AS absolute_ttl_seconds',
    order: 'public.vaitro.ma_vai_tro',
  },
  permissions: {
    from: 'public.quyenhan', columns: 'ma_quyen_han::text, ten_quyen_han, nhom_quyen', order: 'public.quyenhan.ma_quyen_han',
  },
});

// All accounts the actor may administer: staff of the actor's branch plus every patient account (patients have no branch).
const USER_FROM = `public.taikhoan a JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi
  LEFT JOIN public.vaitro vt ON vt.ma_vai_tro = a.ma_vai_tro
  LEFT JOIN public.nhanvien s ON s.ma_nhan_vien = a.ma_nguoi LEFT JOIN public.benhnhan b ON b.ma_benh_nhan = a.ma_nguoi
  LEFT JOIN public.chinhanh cn ON cn.ma_chi_nhanh = s.ma_chi_nhanh
  LEFT JOIN public.khoaphong kp ON kp.ma_khoa_phong = s.ma_khoa_phong LEFT JOIN public.phongkham pk ON pk.ma_phong_kham = s.ma_phong_kham`;
const USER_SCOPE = `((s.ma_nhan_vien IS NOT NULL AND s.ma_chi_nhanh = (SELECT actor.ma_chi_nhanh FROM public.nhanvien actor WHERE actor.ma_nhan_vien = $1))
  OR (s.ma_nhan_vien IS NULL AND b.ma_benh_nhan IS NOT NULL))`;

const USER_SCOPE_ANY_BRANCH = `(s.ma_nhan_vien IS NOT NULL OR b.ma_benh_nhan IS NOT NULL)`;

function createAdministrationRepository(pool) {
  return {
    // Sheet `GET /api/admin/users`: global admin sees all branches; other staff see own branch + all patients.
    async users(staffId, page, limit, roleId, userType = null, { anyBranch = false } = {}) {
      const values = anyBranch ? [] : [staffId];
      const scope = anyBranch ? USER_SCOPE_ANY_BRANCH : USER_SCOPE;
      let filter = '';
      if (roleId) { values.push(roleId); filter += ` AND a.ma_vai_tro = $${values.length}`; }
      if (userType === 'patient') filter += ' AND s.ma_nhan_vien IS NULL';
      else if (userType === 'staff') filter += ' AND s.ma_nhan_vien IS NOT NULL';
      const [count, items] = await Promise.all([
        pool.query(`SELECT count(*)::text AS total FROM ${USER_FROM} WHERE ${scope}${filter}`, values),
        pool.query(`SELECT a.ma_tai_khoan::text AS user_id, n.ho_ten AS full_name, n.so_dien_thoai AS phone,
            a.ma_vai_tro::text AS role_id, vt.ten_vai_tro AS role_name, vt.ten_hien_thi AS role_display_name, a.trang_thai_hoat_dong AS is_active,
            CASE WHEN s.ma_nhan_vien IS NULL THEN 'patient' ELSE 'staff' END AS user_type,
            s.ma_khoa_phong::text AS department_id, kp.ten_khoa_phong AS department_name,
            s.ma_phong_kham::text AS room_id, pk.ten_phong_kham AS room_name
          FROM ${USER_FROM} WHERE ${scope}${filter} ORDER BY a.ma_tai_khoan
          LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, limit, (page - 1) * limit]),
      ]);
      return { items: items.rows, total: Number(count.rows[0].total) };
    },
    async user(staffId, id, { anyBranch = false } = {}) {
      const scope = anyBranch ? USER_SCOPE_ANY_BRANCH : USER_SCOPE;
      const values = anyBranch ? [id] : [staffId, id];
      const idParam = anyBranch ? '$1' : '$2';
      const { rows } = await pool.query(`SELECT a.ma_tai_khoan::text AS user_id, a.ten_dang_nhap AS username, n.ho_ten AS full_name,
          n.so_dien_thoai AS phone, a.ma_vai_tro::text AS role_id, vt.ten_vai_tro AS role_name, vt.ten_hien_thi AS role_display_name,
          a.trang_thai_hoat_dong AS is_active, n.gioi_tinh AS gender,
          n.ngay_sinh::text AS birth_date, n.duong_dan_anh_dai_dien AS avatar_path,
          s.ma_chi_nhanh::text AS branch_id, cn.ten_chi_nhanh AS branch_name,
          s.ma_khoa_phong::text AS department_id, kp.ten_khoa_phong AS department_name,
          s.ma_phong_kham::text AS room_id, pk.ten_phong_kham AS room_name,
          a.ma_nguoi::text AS person_id,
          (s.ma_nhan_vien IS NULL) AS is_patient
        FROM ${USER_FROM} WHERE ${scope} AND a.ma_tai_khoan = ${idParam}`, values);
      return rows[0] || null;
    },
    async roleList() {
      const { rows } = await pool.query(`SELECT ma_vai_tro::text AS id, ten_vai_tro AS name, ten_hien_thi AS display_name,
        mo_ta_vai_tro AS description FROM public.vaitro ORDER BY ma_vai_tro LIMIT 1001`);
      if (rows.length > 1000) throw new Error('Role list exceeds supported limit');
      return rows;
    },
    async permissionList() {
      const { rows } = await pool.query(`SELECT ma_quyen_han::text AS id, ten_quyen_han AS name, mo_ta AS description,
        thoi_diem_tao AS created_at, thoi_diem_cap_nhat AS updated_at FROM public.quyenhan ORDER BY ma_quyen_han LIMIT 1001`);
      if (rows.length > 1000) throw new Error('Permission list exceeds supported limit');
      return rows;
    },
    async roleExists(roleId) {
      const { rows } = await pool.query('SELECT 1 FROM public.vaitro WHERE ma_vai_tro = $1', [roleId]);
      return rows.length > 0;
    },
    async rolePermissionDetails(roleId) {
      const { rows } = await pool.query(`SELECT q.ma_quyen_han::text AS permission_id, q.ten_quyen_han AS name,
          q.mo_ta AS description, vq.thoi_diem_gan AS assigned_at
        FROM public.vaitroquyenhan vq JOIN public.quyenhan q ON q.ma_quyen_han = vq.ma_quyen_han
        WHERE vq.ma_vai_tro = $1 ORDER BY q.ma_quyen_han LIMIT 1001`, [roleId]);
      if (rows.length > 1000) throw new Error('Role permission list exceeds supported limit');
      return rows;
    },
    async rolePermissions(roleId) {
      const { rows } = await pool.query(`SELECT q.ma_quyen_han::text, q.ten_quyen_han, q.nhom_quyen
        FROM public.vaitroquyenhan vq JOIN public.quyenhan q ON q.ma_quyen_han = vq.ma_quyen_han
        WHERE vq.ma_vai_tro = $1 ORDER BY q.ma_quyen_han LIMIT 1001`, [roleId]);
      if (rows.length > 1000) throw new Error('Role permission list exceeds supported limit');
      return { items: rows };
    },
    async list(resource, page, limit, principal) {
      // SQL identifiers come exclusively from this fixed internal catalogue.
      const query = QUERIES[resource];
      if (!query) throw new Error('Unsupported administration resource');
      // Derive branch from the authenticated staff identity in the database.
      // A caller-supplied branch must never widen the account directory.
      const scoped = resource === 'accounts';
      if (scoped && !principal?.staff_id) throw new Error('Staff identity required');
      const anyBranch = scoped && principal?.role_name === 'admin';
      const values = scoped && !anyBranch ? [principal.staff_id] : [];
      const where = scoped && !anyBranch ? ' WHERE s.ma_chi_nhanh = (SELECT actor.ma_chi_nhanh FROM public.nhanvien actor WHERE actor.ma_nhan_vien = $1)' : '';
      const [count, items] = await Promise.all([
        pool.query(`SELECT count(*)::text AS total FROM ${query.from}${where}`, values),
        pool.query(`SELECT ${query.columns} FROM ${query.from}${where} ORDER BY ${query.order} LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, limit, (page - 1) * limit]),
      ]);
      return { items: items.rows, total: Number(count.rows[0].total), page, limit };
    },
  };
}

module.exports = { createAdministrationRepository };
