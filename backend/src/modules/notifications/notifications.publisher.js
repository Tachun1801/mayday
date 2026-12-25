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
  appCode = 'DRMAYDAY_WEB',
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
     ORDER BY ma_tai_khoan ASC`,
    [String(patientId)],
  );
  const accountIds = accountRows.map((row) => row?.id).filter(Boolean);
  if (!accountIds.length) return null;

  const trimmedTitle = title.trim();
  const trimmedContent = typeof content === 'string' && content.trim() ? content.trim() : null;
  const serializedData = data ? JSON.stringify(data) : null;
  const ids = [];
  for (const accountId of accountIds) {
    const { rows } = await db.query(
      `INSERT INTO public.thongbao
        (ma_tai_khoan, ma_loai_thong_bao, ma_ung_dung, tieu_de, noi_dung, du_lieu)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING ma_thong_bao::text AS id`,
      [accountId, type, appCode ?? null, trimmedTitle, trimmedContent, serializedData],
    );
    if (rows[0]?.id) ids.push(rows[0].id);
  }
  return {
    id: ids[0] || null,
    ids,
    account_id: accountIds[0],
    account_ids: accountIds,
    type,
  };
}

async function publishPatientNotificationSafely(client, payload, { onError } = {}) {
  if (!client || !payload?.patientId) return null;
  try {
    await client.query('SAVEPOINT sp_patient_notif');
  } catch (err) {
    if (typeof onError === 'function') onError(err);
    return null;
  }
  try {
    const result = await publishPatientNotification(client, payload);
    await client.query('RELEASE SAVEPOINT sp_patient_notif');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK TO SAVEPOINT sp_patient_notif');
      await client.query('RELEASE SAVEPOINT sp_patient_notif');
    } catch {
      // Ignore rollback cleanup error on non-transactional mocks
    }
    if (typeof onError === 'function') onError(err);
    return null;
  }
}

module.exports = {
  NOTIFICATION_TYPES,
  publishPatientNotification,
  publishPatientNotificationSafely,
};
