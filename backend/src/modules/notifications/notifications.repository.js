function createNotificationsRepository(pool) {
  return {
    async registerDevice({ accountId, appCode, provider, token, platform, sessionId, metadata }) {
      const { rows } = await pool.query(
        'SELECT public.fn_dang_ky_thiet_bi($1::bigint, $2::text, $3::text, $4::text, $5::text, $6::bigint, $7::jsonb)::text AS device_id',
        [accountId, appCode, provider, token, platform, sessionId || null, metadata ? JSON.stringify(metadata) : null],
      );
      return rows[0].device_id;
    },

    async deviceTimes(deviceId) {
      const { rows } = await pool.query(
        'SELECT thoi_diem_tao AS created_at, thoi_diem_cap_nhat AS updated_at FROM public.thietbinhanthongbao WHERE ma_thiet_bi = $1::bigint',
        [deviceId],
      );
      return rows[0] || {};
    },

    async listForAccount(accountId, { limit, offset, unreadOnly, type }) {
      const values = [accountId];
      const baseWhere = ['ma_tai_khoan = $1', 'thoi_diem_xoa IS NULL'];
      const extraWhere = [];
      if (unreadOnly) extraWhere.push('thoi_diem_doc IS NULL');
      if (type) {
        values.push(type);
        extraWhere.push(`ma_loai_thong_bao = $${values.length}`);
      }
      const where = [...baseWhere, ...extraWhere];
      const totalExpr = extraWhere.length
        ? `count(*) FILTER (WHERE ${extraWhere.join(' AND ')})::text`
        : 'count(*)::text';
      const counts = await pool.query(
        `SELECT ${totalExpr} AS total,
          count(*) FILTER (WHERE thoi_diem_doc IS NULL)::text AS unread_count
         FROM public.thongbao WHERE ${baseWhere.join(' AND ')}`,
        values,
      );
      const { rows } = await pool.query(
        `SELECT ma_thong_bao::text AS id, ma_loai_thong_bao AS type, ma_ung_dung AS app_code,
          tieu_de AS title, noi_dung AS content, du_lieu AS data,
          thoi_diem_doc AS read_at, thoi_diem_tao AS created_at
         FROM public.thongbao
         WHERE ${where.join(' AND ')}
         ORDER BY thoi_diem_tao DESC, ma_thong_bao DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset],
      );
      return {
        items: rows.map((row) => ({ ...row, is_read: row.read_at !== null })),
        total: Number(counts.rows[0]?.total || 0),
        unread_count: Number(counts.rows[0]?.unread_count || 0),
      };
    },

    async findActiveOwner(id) {
      const { rows } = await pool.query(
        'SELECT ma_tai_khoan::text AS account_id, thoi_diem_doc AS read_at FROM public.thongbao WHERE ma_thong_bao = $1 AND thoi_diem_xoa IS NULL',
        [id],
      );
      return rows[0] || null;
    },

    async markRead(id, accountId) {
      const { rows } = await pool.query(
        'SELECT public.fn_danh_dau_da_doc($1::bigint, $2::bigint) AS updated',
        [id, accountId],
      );
      return rows[0]?.updated === true;
    },

    async markAllRead(accountId, appCode) {
      const { rows } = await pool.query(
        'SELECT public.fn_danh_dau_doc_tat_ca($1::bigint, $2::text) AS marked',
        [accountId, appCode],
      );
      return Number(rows[0]?.marked || 0);
    },

    async softDelete(id, accountId) {
      const { rows } = await pool.query(
        'SELECT public.fn_xoa_thong_bao($1::bigint, $2::bigint) AS deleted',
        [id, accountId],
      );
      return rows[0]?.deleted === true;
    },

    async listActiveDevices(accountId) {
      const { rows } = await pool.query(
        `SELECT ma_thiet_bi::text AS device_id,
           ma_ung_dung AS app_code,
           nha_cung_cap AS provider,
           nen_tang AS platform,
           ma_phien_dang_nhap::text AS session_id,
           token,
           du_lieu_bo_sung AS metadata
         FROM public.v_thietbinhanthongbao_hieu_luc
         WHERE ma_tai_khoan = $1::bigint
         ORDER BY ma_thiet_bi DESC`,
        [accountId],
      );
      return rows;
    },

    async findActiveDeviceOwner(deviceId) {
      const { rows } = await pool.query(
        `SELECT ma_tai_khoan::text AS account_id
         FROM public.thietbinhanthongbao
         WHERE ma_thiet_bi = $1::bigint AND thoi_diem_vo_hieu IS NULL`,
        [deviceId],
      );
      return rows[0] || null;
    },

    async deactivateDevice(deviceId, accountId) {
      const { rowCount } = await pool.query(
        `UPDATE public.thietbinhanthongbao
         SET thoi_diem_vo_hieu = GREATEST(CURRENT_TIMESTAMP, thoi_diem_tao),
             ly_do_vo_hieu = 'NGUOI_DUNG_TAT',
             thoi_diem_cap_nhat = GREATEST(CURRENT_TIMESTAMP, thoi_diem_tao)
         WHERE ma_thiet_bi = $1::bigint
           AND ma_tai_khoan = $2::bigint
           AND thoi_diem_vo_hieu IS NULL`,
        [deviceId, accountId],
      );
      return rowCount > 0;
    },
  };
}

module.exports = { createNotificationsRepository };
