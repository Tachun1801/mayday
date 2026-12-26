const { withTransaction } = require('../../database/transaction');

const ACCOUNT_COLUMNS = `
  a.ma_tai_khoan::text AS account_id,
  a.ma_nguoi::text AS person_id,
  a.ten_dang_nhap AS username,
  a.mat_khau_ma_hoa AS password_hash,
  a.trang_thai_hoat_dong AS is_active,
  a.ma_vai_tro::text AS role_id,
  vt.ten_vai_tro AS role_name,
  vt.ten_hien_thi AS role_display_name,
  n.ho_ten AS full_name,
  n.so_dien_thoai AS phone,
  n.ngay_sinh::text AS birth_date,
  n.gioi_tinh AS gender,
  n.duong_dan_anh_dai_dien AS avatar_path,
  nv.ma_nhan_vien::text AS staff_id,
  nv.ma_chi_nhanh::text AS branch_id,
  nv.ma_khoa_phong::text AS department_id,
  nv.ma_phong_kham::text AS room_id,
  bn.ma_benh_nhan::text AS patient_id,
  ARRAY(
    SELECT q.ten_quyen_han
    FROM public.vaitroquyenhan vq
    JOIN public.quyenhan q ON q.ma_quyen_han = vq.ma_quyen_han
    WHERE vq.ma_vai_tro = a.ma_vai_tro
    ORDER BY q.ten_quyen_han
  ) AS permissions`;
const ACCOUNT_FROM = `FROM public.taikhoan a
  JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi
  LEFT JOIN public.vaitro vt ON vt.ma_vai_tro = a.ma_vai_tro
  LEFT JOIN public.nhanvien nv ON nv.ma_nhan_vien = a.ma_nguoi
  LEFT JOIN public.benhnhan bn ON bn.ma_benh_nhan = a.ma_nguoi`;

function createAuthRepository(pool) {
  return {
    async findByUsername(username) {
      const { rows } = await pool.query(`SELECT ${ACCOUNT_COLUMNS} ${ACCOUNT_FROM}
        WHERE lower(a.ten_dang_nhap) = lower($1) LIMIT 1`, [username]);
      return rows[0] || null;
    },
    async findActiveByPhone(phone) {
      const { rows } = await pool.query(`SELECT ${ACCOUNT_COLUMNS} ${ACCOUNT_FROM}
        WHERE n.so_dien_thoai = $1 AND a.trang_thai_hoat_dong = true LIMIT 2`, [phone]);
      return rows;
    },
    async findByAccountId(accountId) {
      const { rows } = await pool.query(`SELECT ${ACCOUNT_COLUMNS} ${ACCOUNT_FROM}
        WHERE a.ma_tai_khoan = $1 LIMIT 1`, [accountId]);
      return rows[0] || null;
    },
    // Session objects live in the shared DB (phiendangnhap/refreshtoken); all state changes go through its fn_* functions.
    // Single-device policy (Slide 2): locks the account row FOR UPDATE inside a transaction so concurrent logins
    // serialize under READ COMMITTED and cannot leave two active sessions simultaneously.
    async createSession(accountId, tokenHash, platform, deviceName, ip, personId, expectedPasswordHash = null) {
      return withTransaction(pool, async (client) => {
        const { rows: locked } = await client.query(
          'SELECT trang_thai_hoat_dong AS is_active, mat_khau_ma_hoa AS password_hash FROM public.taikhoan WHERE ma_tai_khoan = $1 FOR UPDATE',
          [accountId],
        );
        if (!locked[0] || locked[0].is_active !== true || (expectedPasswordHash !== null && locked[0].password_hash !== expectedPasswordHash)) {
          return null;
        }
        const { rows } = await client.query(
          `SELECT s.session_id::text AS session_id,
            public.fn_thu_hoi_moi_phien($1::bigint, 'DANG_XUAT', $6::bigint, s.session_id) AS revoked_others
          FROM public.fn_tao_phien_dang_nhap($1::bigint, $2::bytea, $3::text, $4::text, $5::inet) AS s(session_id)`,
          [accountId, tokenHash, platform, deviceName, ip, personId]);
        return rows[0].session_id;
      });
    },
    // Single autocommit statement: a reuse revocation (TAI_SU_DUNG) is committed even though the caller then rejects the request.
    // Passing '-1 second' when graceSeconds === 0 disables the 30s DB default grace window for strict replay detection.
    async rotateRefreshToken(oldHash, newHash, ip, graceSeconds = 0) {
      const graceInterval = graceSeconds > 0 ? `${graceSeconds} seconds` : '-1 second';
      const { rows } = await pool.query('SELECT public.fn_lam_moi_refresh_token($1::bytea, $2::bytea, $3::inet, $4::interval) AS status',
        [oldHash, newHash, ip, graceInterval]);
      return rows[0].status;
    },
    async findSessionByTokenHash(tokenHash) {
      const { rows } = await pool.query(`SELECT p.ma_phien_dang_nhap::text AS session_id, p.ma_tai_khoan::text AS account_id
        FROM public.refreshtoken r JOIN public.phiendangnhap p ON p.ma_phien_dang_nhap = r.ma_phien_dang_nhap
        WHERE r.token_hash = $1::bytea`, [tokenHash]);
      return rows[0] || null;
    },
    async isSessionActive(sessionId) {
      const { rows } = await pool.query('SELECT public.fn_phien_con_hieu_luc($1::bigint) AS active', [sessionId]);
      return rows[0].active === true;
    },
    async revokeSession(sessionId, accountId, personId) {
      const { rows } = await pool.query(`SELECT public.fn_thu_hoi_phien($1::bigint, $2::bigint, 'DANG_XUAT', $3::bigint) AS revoked`,
        [sessionId, accountId, personId]);
      return rows[0].revoked === true;
    },
    async updatePerson(personId, accountId, changes) {
      const columns = { full_name: 'ho_ten', phone: 'so_dien_thoai', birth_date: 'ngay_sinh', gender: 'gioi_tinh' };
      const fields = Object.keys(changes);
      if (!fields.length || !fields.every((field) => Object.hasOwn(columns, field))) {
        throw new Error('Invalid internal profile update');
      }
      const assignments = fields.map((field, index) => `${columns[field]} = $${index + 1}`);
      const values = fields.map((field) => changes[field]);
      const personIndex = values.push(personId);
      const accountIndex = values.push(accountId);
      const { rows } = await pool.query(`UPDATE public.nguoi SET ${assignments.join(', ')}
        WHERE ma_nguoi = $${personIndex}
          AND EXISTS (SELECT 1 FROM public.taikhoan a WHERE a.ma_tai_khoan = $${accountIndex}
            AND a.ma_nguoi = public.nguoi.ma_nguoi AND a.trang_thai_hoat_dong = true)
        RETURNING ma_nguoi::text AS person_id`, values);
      return rows[0] || null;
    },
    async changePassword(accountId, previousHash, replacementHash) {
      const { rows } = await pool.query(`UPDATE public.taikhoan SET mat_khau_ma_hoa = $1
        WHERE ma_tai_khoan = $2 AND mat_khau_ma_hoa = $3 AND trang_thai_hoat_dong = true
        RETURNING ma_tai_khoan::text AS account_id`, [replacementHash, accountId, previousHash]);
      return rows[0] || null;
    },
  };
}

module.exports = { createAuthRepository };
