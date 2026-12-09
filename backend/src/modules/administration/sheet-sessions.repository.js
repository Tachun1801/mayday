// SQL for admin session control: the active-session view and the DB revoke functions (fn_thu_hoi_moi_phien / fn_thu_hoi_phien).
// The functions re-check the THU_HOI_PHIEN_DANG_NHAP permission themselves and raise P0001 when the caller lacks it.
function createSessionAdminRepository(pool) {
  return {
    async listActive(accountId) {
      const { rows } = await pool.query(`SELECT ma_phien_dang_nhap::text AS session_id, nen_tang AS platform, ten_thiet_bi AS device_name,
          host(dia_chi_ip_cuoi) AS last_ip, thoi_diem_tao AS created_at, thoi_diem_hoat_dong_cuoi AS last_active_at, thoi_diem_het_han AS expires_at
        FROM public.v_phiendangnhap_hieu_luc WHERE ma_tai_khoan = $1::bigint ORDER BY thoi_diem_hoat_dong_cuoi DESC, ma_phien_dang_nhap DESC`, [accountId]);
      return rows;
    },
    async revokeAll(accountId, reason, revokerPersonId) {
      const { rows } = await pool.query('SELECT public.fn_thu_hoi_moi_phien($1::bigint, $2::text, $3::bigint, NULL) AS revoked',
        [accountId, reason, revokerPersonId]);
      return rows[0].revoked;
    },
    async revokeOne(sessionId, accountId, reason, revokerPersonId) {
      const { rows } = await pool.query('SELECT public.fn_thu_hoi_phien($1::bigint, $2::bigint, $3::text, $4::bigint) AS revoked',
        [sessionId, accountId, reason, revokerPersonId]);
      return rows[0].revoked === true;
    },
  };
}

module.exports = { createSessionAdminRepository };
