const NOTIFICATION_TYPES = Object.freeze([
  'HE_THONG',
  'DON_THUOC',
  'KET_QUA_CAN_LAM_SANG',
  'NHAC_TAI_KHAM',
  'NHAC_NHAT_KY',
]);

const APP_CODE_RE = /^[A-Z0-9_]+$/;

async function publishPatientNotification(db, {
  patientId,
  type,
  title,
  content = null,
  data = null,
  appCode = 'WEB_PATIENT',
} = {}) {
  if (!NOTIFICATION_TYPES.includes(type)) {
    throw new Error(`Unsupported notification type: ${type}`);
  }
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 200) {
    throw new Error('Notification title must be a non-empty string up to 200 characters');
  }
  if (data !== null && data !== undefined && (typeof data !== 'object' || Array.isArray(data))) {
    throw new Error('Notification data payload must be a plain JSON object or null');
  }
  if (appCode !== null && appCode !== undefined && !APP_CODE_RE.test(appCode)) {
    throw new Error('Notification appCode must match ^[A-Z0-9_]+$');
  }
  if (!db || !patientId) return null;

  const { rows: accountRows } = await db.query(
    `SELECT ma_tai_khoan::text AS id
     FROM public.taikhoan
     WHERE ma_nguoi = $1 AND trang_thai_hoat_dong = true
     ORDER BY ma_tai_khoan ASC
     LIMIT 1`,
    [String(patientId)],
  );
  const accountId = accountRows[0]?.id;
  if (!accountId) return null;

  const { rows } = await db.query(
    `INSERT INTO public.thongbao
      (ma_tai_khoan, ma_loai_thong_bao, ma_ung_dung, tieu_de, noi_dung, du_lieu)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING ma_thong_bao::text AS id`,
    [
      accountId,
      type,
      appCode ?? null,
      title.trim(),
      typeof content === 'string' && content.trim() ? content.trim() : null,
      data ? JSON.stringify(data) : null,
    ],
  );
  return {
    id: rows[0]?.id || null,
    account_id: accountId,
    type,
  };
}

module.exports = {
  NOTIFICATION_TYPES,
  publishPatientNotification,
};
