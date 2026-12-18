const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');

function normalizeId(raw, label = 'identifier') {
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
    return String(raw);
  }
  if (!isBigintId(raw)) {
    throw new HttpError(400, '2003', `Invalid ${label}`);
  }
  return String(raw);
}

function createOwnSessionsService(pool) {
  function requireDb() {
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
  }

  return {
    async listOwnSessions(principal, currentSessionId) {
      requireDb();
      if (!principal?.account_id) throw new HttpError(401, '3003', 'User not authenticated');
      const accountId = normalizeId(String(principal.account_id), 'account_id');
      const { rows } = await pool.query(
        `SELECT ma_phien_dang_nhap::text AS session_id,
           nen_tang AS platform,
           ten_thiet_bi AS device_name,
           host(dia_chi_ip_cuoi) AS last_ip,
           thoi_diem_tao AS created_at,
           thoi_diem_hoat_dong_cuoi AS last_active_at,
           thoi_diem_het_han AS expires_at
         FROM public.v_phiendangnhap_hieu_luc
         WHERE ma_tai_khoan = $1::bigint
         ORDER BY thoi_diem_hoat_dong_cuoi DESC, ma_phien_dang_nhap DESC`,
        [accountId],
      );
      const currentSid = currentSessionId == null ? '' : String(currentSessionId);
      return {
        items: rows.map((row) => ({
          session_id: String(row.session_id),
          platform: row.platform ?? null,
          device_name: row.device_name ?? null,
          last_ip: row.last_ip ?? null,
          created_at: row.created_at,
          last_active_at: row.last_active_at,
          expires_at: row.expires_at,
          is_current: String(row.session_id) === currentSid,
        })),
      };
    },

    async revokeOwnSession(principal, currentSessionId, rawSessionId) {
      requireDb();
      if (!principal?.account_id || !principal?.person_id) {
        throw new HttpError(401, '3003', 'User not authenticated');
      }
      const targetSessionId = normalizeId(rawSessionId, 'session_id');
      const accountId = normalizeId(String(principal.account_id), 'account_id');
      const personId = normalizeId(String(principal.person_id), 'person_id');
      let revoked;
      try {
        const { rows } = await pool.query(
          'SELECT public.fn_thu_hoi_phien($1::bigint, $2::bigint, $3::text, $4::bigint) AS revoked',
          [targetSessionId, accountId, 'MAT_THIET_BI', personId],
        );
        revoked = rows[0]?.revoked === true;
      } catch (error) {
        if (error?.code === 'P0001') {
          throw new HttpError(403, '3101', 'Permission denied');
        }
        throw error;
      }
      if (!revoked) {
        throw new HttpError(404, null, 'Session not found');
      }
      return {
        revoked: true,
        signed_out_current: targetSessionId === String(currentSessionId || ''),
      };
    },
  };
}

module.exports = { createOwnSessionsService };
