const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');
const { withTransaction } = require('../../database/transaction');
const { image, filename } = require('./media.validation');
const repository = require('./media.repository');
function id(value) {
  if (!isBigintId(value)) throw new HttpError(400, '2003', 'Invalid identifier');
  return value;
}
function writable(record) {
  if (!record) throw new HttpError(404, '4001', 'Medical record not found');
  if (!['draft', 'in_progress'].includes(record.status)) throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
}
function parseAttachmentMeta(meta = {}) {
  const rawCat = meta?.category;
  const rawDesc = meta?.description;
  const rawBlur = meta?.blurScore;
  let category = null;
  if (rawCat !== undefined && rawCat !== null) {
    if (typeof rawCat !== 'string' || rawCat.includes('\0') || [...rawCat.trim()].length > 100) {
      throw new HttpError(400, '2003', 'Invalid attachment category');
    }
    const trimmed = rawCat.trim();
    category = trimmed.length ? trimmed : null;
  }
  let description = null;
  if (rawDesc !== undefined && rawDesc !== null) {
    if (typeof rawDesc !== 'string' || rawDesc.includes('\0') || [...rawDesc.trim()].length > 2000) {
      throw new HttpError(400, '2003', 'Invalid attachment description');
    }
    const trimmed = rawDesc.trim();
    description = trimmed.length ? trimmed : null;
  }
  let blurScore = null;
  if (rawBlur !== undefined && rawBlur !== null && rawBlur !== '') {
    const rawStr = typeof rawBlur === 'number'
      ? String(rawBlur)
      : (typeof rawBlur === 'string' ? rawBlur.trim() : null);
    if (!rawStr || !/^\d+(?:\.\d+)?$/.test(rawStr)) {
      throw new HttpError(400, '2003', 'Invalid attachment blur score');
    }
    const parsed = Number(rawStr);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 9999.99) {
      throw new HttpError(400, '2003', 'Invalid attachment blur score');
    }
    blurScore = parsed.toFixed(2);
  }
  return { category, description, blurScore };
}
const storageError = () => new HttpError(503, '9903', 'Image storage unavailable or upload outcome requires readback');
function createMediaService(pool, storage, { warn = () => console.warn('Image storage reconciliation required') } = {}) {
  function available() { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); }
  async function cleanup(publicId) { try { await storage.destroy(publicId); } catch { warn(); } }
  return {
    async upload(principal, recordId, buffer, mime, encodedName, meta = {}) {
      id(recordId);
      if (!principal?.account_id || (!principal.patient_id && !principal.staff_id)) throw new HttpError(403, '3101', 'Permission denied');
      const accountId = id(String(principal.account_id));
      const cleanMeta = parseAttachmentMeta(meta);
      const info = image(buffer, mime), original = filename(encodedName, info.format);
      available();
      writable(await repository.uploadRecord(pool, recordId, principal));
      if (!storage) throw storageError();
      const publicId = storage.newId();
      let asset;
      try { asset = await storage.upload(buffer, info, publicId); }
      catch { warn(); await cleanup(publicId); throw storageError(); }
      let metadataReady = false;
      try {
        return await withTransaction(pool, async (client) => {
          // Upload is outside the transaction. Recheck under the same parent
          // lock used by clinical completion before persisting any metadata.
          writable(await repository.uploadRecord(client, recordId, principal, true));
          const result = await repository.insertAttachment(client, recordId, accountId, original, asset, cleanMeta);
          metadataReady = true;
          return result;
        });
      } catch (error) {
        if (metadataReady) {
          // COMMIT may have succeeded despite a lost response. Do not destroy
          // an object that may now be referenced, even if readback is absent.
          try { const result = await repository.confirmAttachment(pool, recordId, accountId, asset.locator); if (result) return result; } catch { /* Preserve private object for reconciliation. */ }
          warn(); throw storageError();
        }
        await cleanup(publicId);
        if (['23503', '23514', '23502', '22001'].includes(error.code)) throw new HttpError(400, '2003', 'Invalid attachment metadata');
        throw error;
      }
    },
    // All-or-nothing batch upload: uploads all assets first (cleaning up prior uploads on mid-batch failure), then persists
    // all metadata in one locked transaction so a concurrent record completion rolls back DB rows and cleans up every asset.
    async uploadBatch(principal, recordId, entries, meta = {}) {
      id(recordId);
      if (!principal?.account_id || (!principal.patient_id && !principal.staff_id)) throw new HttpError(403, '3101', 'Permission denied');
      const accountId = id(String(principal.account_id));
      const cleanMeta = parseAttachmentMeta(meta);
      const validated = entries.map(({ buffer, mime, encodedName, blurScore }) => {
        const info = image(buffer, mime);
        const itemMeta = blurScore !== undefined
          ? parseAttachmentMeta({ ...meta, blurScore })
          : cleanMeta;
        return { buffer, info, original: filename(encodedName, info.format), itemMeta };
      });
      available();
      writable(await repository.uploadRecord(pool, recordId, principal));
      if (!storage) throw storageError();
      const uploaded = [];
      for (const item of validated) {
        const publicId = storage.newId();
        try {
          const asset = await storage.upload(item.buffer, item.info, publicId);
          uploaded.push({ publicId, original: item.original, asset, itemMeta: item.itemMeta });
        } catch {
          warn();
          await cleanup(publicId);
          for (const prior of uploaded) await cleanup(prior.publicId);
          throw storageError();
        }
      }
      let metadataReady = false;
      try {
        return await withTransaction(pool, async (client) => {
          writable(await repository.uploadRecord(client, recordId, principal, true));
          const created = [];
          for (const item of uploaded) {
            created.push(await repository.insertAttachment(client, recordId, accountId, item.original, item.asset, item.itemMeta));
          }
          metadataReady = true;
          return created;
        });
      } catch (error) {
        if (metadataReady) {
          try {
            const confirmed = [];
            for (const item of uploaded) {
              const result = await repository.confirmAttachment(pool, recordId, accountId, item.asset.locator);
              if (!result) break;
              confirmed.push(result);
            }
            if (confirmed.length === uploaded.length) return confirmed;
          } catch { /* Preserve private objects for reconciliation. */ }
          warn(); throw storageError();
        }
        for (const item of uploaded) await cleanup(item.publicId);
        if (['23503', '23514', '23502', '22001'].includes(error.code)) throw new HttpError(400, '2003', 'Invalid attachment metadata');
        throw error;
      }
    },
    async list(principal, recordId, paging) {
      id(recordId); available();
      if (!await repository.uploadRecord(pool, recordId, principal)) throw new HttpError(404, '4001', 'Medical record not found');
      return repository.listAttachments(pool, principal, recordId, paging);
    },
    async download(principal, recordId, attachmentId) {
      id(recordId); id(attachmentId); available();
      const row = await repository.attachment(pool, principal, recordId, attachmentId);
      if (!row) throw new HttpError(404, '6005', 'Image attachment not found');
      if (!storage) throw storageError();
      try { return await storage.download(row.locator); } catch { throw storageError(); }
    },
  };
}
module.exports = { createMediaService };
