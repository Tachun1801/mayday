function createRecoveryRepository(pool) {
  return {
    async findActiveByExactUsername(db, username) {
      const { rows } = await db.query(
        `SELECT a.ma_tai_khoan::text AS account_id, a.ten_dang_nhap AS username, n.so_dien_thoai AS phone
         FROM public.taikhoan a
         JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi
         WHERE lower(a.ten_dang_nhap) = lower($1) AND a.trang_thai_hoat_dong = true
         LIMIT 1`,
        [username],
      );
      return rows[0] || null;
    },

    async findActiveUsernamesByPhone(db, phone) {
      const { rows } = await db.query(
        `SELECT a.ma_tai_khoan::text AS account_id, a.ten_dang_nhap AS username, n.so_dien_thoai AS phone
         FROM public.taikhoan a
         JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi
         WHERE n.so_dien_thoai = $1 AND a.trang_thai_hoat_dong = true
         ORDER BY a.ma_tai_khoan
         LIMIT 2`,
        [phone],
      );
      return rows;
    },

    async createRecoveryCode(client, { username, hash, ip }) {
      const { rows } = await client.query(
        `SELECT ket_qua, ma_khoi_phuc_moi::text AS recovery_id, kenh, dia_chi_gui
         FROM public.fn_tao_ma_khoi_phuc($1::text, $2::bytea, $3::inet)`,
        [username, hash, ip || null],
      );
      return rows[0] || { ket_qua: 'KHONG_TIM_THAY' };
    },

    async checkRecoveryCode({ username, hash }) {
      const { rows } = await pool.query(
        'SELECT public.fn_kiem_tra_ma_khoi_phuc($1::text, $2::bytea) AS status',
        [username, hash],
      );
      return rows[0]?.status || 'KHONG_HOP_LE';
    },

    async resetPassword({ username, hash, passwordHash }) {
      const { rows } = await pool.query(
        'SELECT public.fn_dat_lai_mat_khau($1::text, $2::bytea, $3::text) AS status',
        [username, hash, passwordHash],
      );
      return rows[0]?.status || 'KHONG_HOP_LE';
    },
  };
}

module.exports = { createRecoveryRepository };
