const { HttpError } = require('../../shared/errors');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../config/auth');
const { withTransaction } = require('../../database/transaction');
const { isBigintId } = require('../../shared/ids');
const { image } = require('../media/media.validation');

function hasAccountsRead(auth, actionPermissions = DEFAULT_ACTION_PERMISSIONS) {
  if (Array.isArray(auth?.allowed_actions)) {
    return auth.allowed_actions.includes('accounts.read');
  }
  const required = actionPermissions['accounts.read'] || [];
  return required.length > 0 && Array.isArray(auth?.permissions) && required.every((perm) => auth.permissions.includes(perm));
}

// Must satisfy PostgreSQL ck_nguoi_anh_dai_dien:
// CHECK (duong_dan_anh_dai_dien IS NULL OR btrim(...) <> '' AND !~ '(^/|://|[?#]|(^|/)[.][.](/|$)|[[:cntrl:]])')
const AVATAR_KEY_RE = /^mayday\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const CK_FORBIDDEN_RE = /(^\/|:\/\/|[?#]|(^|\/)\.\.(\/|$)|\p{Cc})/u;

const storageUnavailable = () => new HttpError(503, '9903', 'Avatar storage unavailable');
const notFound = () => new HttpError(404, '6005', 'Avatar not found');

function parseAvatarKey(key) {
  if (typeof key !== 'string' || !AVATAR_KEY_RE.test(key) || CK_FORBIDDEN_RE.test(key)) return null;
  const dot = key.lastIndexOf('.');
  return { publicId: key.slice(0, dot), format: key.slice(dot + 1) };
}

function toLocator(storage, key) {
  const parsed = parseAvatarKey(key);
  if (!parsed || typeof storage?.locator !== 'function') return null;
  return storage.locator(parsed.publicId, parsed.format);
}

function createAvatarService({ pool, storage, actionPermissions = DEFAULT_ACTION_PERMISSIONS, warn = () => console.warn('Avatar storage cleanup requires reconciliation') }) {
  const db = () => {
    if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
    return pool;
  };

  function requirePrincipal(auth) {
    if (!auth?.account_id || !auth?.person_id) throw new HttpError(401, '3003', 'User not authenticated');
    return { accountId: String(auth.account_id), personId: String(auth.person_id) };
  }

  async function destroyKeyBestEffort(key) {
    if (!key || !storage) return;
    const locator = toLocator(storage, key);
    if (!locator || (typeof storage.owns === 'function' && !storage.owns(locator))) return;
    try {
      if (typeof storage.destroyLocator === 'function') await storage.destroyLocator(locator);
      else {
        const parsed = parseAvatarKey(key);
        if (parsed && typeof storage.destroy === 'function') await storage.destroy(parsed.publicId);
      }
    } catch {
      warn();
    }
  }

  async function destroyBestEffort(publicId) {
    if (!publicId || !storage || typeof storage.destroy !== 'function') return;
    try {
      await storage.destroy(publicId);
    } catch {
      warn();
    }
  }

  return {
    async uploadOwn(auth, file) {
      const { accountId, personId } = requirePrincipal(auth);
      db();
      if (!file) throw new HttpError(400, '6001', 'Image file is required');
      const info = image(file.buffer, file.mimetype);
      if (!storage) throw storageUnavailable();

      const publicId = storage.newId();
      const avatarKey = `${publicId}.${info.format}`;
      if (!AVATAR_KEY_RE.test(avatarKey) || CK_FORBIDDEN_RE.test(avatarKey)) {
        throw new Error('Generated avatar key failed safety check');
      }

      try {
        await storage.upload(file.buffer, info, publicId);
      } catch {
        warn();
        await destroyBestEffort(publicId);
        throw storageUnavailable();
      }

      let previousKey = null;
      let updated = false;
      try {
        previousKey = await withTransaction(pool, async (client) => {
          const { rows } = await client.query(
            'SELECT duong_dan_anh_dai_dien AS avatar_path FROM public.nguoi WHERE ma_nguoi = $1 FOR UPDATE',
            [personId],
          );
          if (!rows[0]) throw new HttpError(404, '3007', 'User account not found');
          const oldPath = rows[0].avatar_path ?? null;
          previousKey = oldPath;
          await client.query(
            'UPDATE public.nguoi SET duong_dan_anh_dai_dien = $1 WHERE ma_nguoi = $2',
            [avatarKey, personId],
          );
          updated = true;
          return oldPath;
        });
      } catch (error) {
        if (updated) {
          let confirmed = false;
          let readbackOk = false;
          try {
            const { rows } = await db().query(
              'SELECT duong_dan_anh_dai_dien AS avatar_path FROM public.nguoi WHERE ma_nguoi = $1',
              [personId],
            );
            readbackOk = true;
            confirmed = rows[0]?.avatar_path === avatarKey;
          } catch {
            warn();
          }
          if (confirmed) {
            if (previousKey && previousKey !== avatarKey) {
              await destroyKeyBestEffort(previousKey);
            }
            return {
              avatar_key: avatarKey,
              has_avatar: true,
              avatar_url: `/api/v1/users/${accountId}/avatar`,
            };
          }
          if (!readbackOk) throw error;
        }
        try { await storage.destroy(publicId); } catch { warn(); }
        throw error;
      }

      if (previousKey && previousKey !== avatarKey) {
        await destroyKeyBestEffort(previousKey);
      }

      return {
        avatar_key: avatarKey,
        has_avatar: true,
        avatar_url: `/api/v1/users/${accountId}/avatar`,
      };
    },

    async removeOwn(auth) {
      const { personId } = requirePrincipal(auth);
      db();
      const previousKey = await withTransaction(pool, async (client) => {
        const { rows } = await client.query(
          'SELECT duong_dan_anh_dai_dien AS avatar_path FROM public.nguoi WHERE ma_nguoi = $1 FOR UPDATE',
          [personId],
        );
        if (!rows[0]) throw new HttpError(404, '3007', 'User account not found');
        const oldPath = rows[0].avatar_path ?? null;
        if (oldPath !== null) {
          await client.query('UPDATE public.nguoi SET duong_dan_anh_dai_dien = $1 WHERE ma_nguoi = $2', [null, personId]);
        }
        return oldPath;
      });

      if (previousKey) {
        await destroyKeyBestEffort(previousKey);
      }
      return {};
    },

    async streamOwn(auth) {
      const { personId } = requirePrincipal(auth);
      const { rows } = await db().query(
        'SELECT duong_dan_anh_dai_dien AS avatar_path FROM public.nguoi WHERE ma_nguoi = $1',
        [personId],
      );
      const key = rows[0]?.avatar_path;
      if (!key) throw notFound();
      if (!storage) throw storageUnavailable();
      const locator = toLocator(storage, key);
      if (!locator) throw storageUnavailable();
      try {
        return await storage.download(locator);
      } catch {
        throw storageUnavailable();
      }
    },

    async streamUser(auth, rawTargetAccountId) {
      const { accountId } = requirePrincipal(auth);
      if (!isBigintId(String(rawTargetAccountId))) throw new HttpError(400, '2003', 'Invalid user identifier');
      const targetAccountId = String(rawTargetAccountId);
      if (!auth.staff_id && targetAccountId !== accountId) {
        throw new HttpError(403, '3106', "Cannot access another user's data");
      }
      const isSelf = targetAccountId === accountId;
      const canReadAllPatients = hasAccountsRead(auth, actionPermissions);
      const assignedPatientClause = `EXISTS (
             SELECT 1 FROM public.hosobenhan h
             JOIN public.phienkham pk ON pk.ma_ho_so = h.ma_ho_so
             WHERE h.ma_benh_nhan = a.ma_nguoi AND pk.ma_bac_si = $2
           )`;
      const patientClause = canReadAllPatients
        ? `(nv.ma_nhan_vien IS NULL OR ${assignedPatientClause})`
        : assignedPatientClause;
      const { rows } = await db().query(
        isSelf
          ? `SELECT a.ma_tai_khoan::text AS account_id, n.duong_dan_anh_dai_dien AS avatar_path
             FROM public.taikhoan a JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi
             WHERE a.ma_tai_khoan = $1`
          : `SELECT a.ma_tai_khoan::text AS account_id, n.duong_dan_anh_dai_dien AS avatar_path
             FROM public.taikhoan a
             JOIN public.nguoi n ON n.ma_nguoi = a.ma_nguoi
             LEFT JOIN public.nhanvien nv ON nv.ma_nhan_vien = a.ma_nguoi
             WHERE a.ma_tai_khoan = $1
               AND (${patientClause} OR nv.ma_chi_nhanh = (
                 SELECT actor.ma_chi_nhanh FROM public.nhanvien actor WHERE actor.ma_nhan_vien = $2
               ))`,
        isSelf ? [targetAccountId] : [targetAccountId, String(auth.staff_id)],
      );
      if (!rows[0]) throw new HttpError(404, '3007', 'User account not found');
      if (!rows[0].avatar_path) throw notFound();
      if (!storage) throw storageUnavailable();
      const locator = toLocator(storage, rows[0].avatar_path);
      if (!locator) throw storageUnavailable();
      try {
        return await storage.download(locator);
      } catch {
        throw storageUnavailable();
      }
    },
  };
}

module.exports = { createAvatarService, parseAvatarKey, AVATAR_KEY_RE };
