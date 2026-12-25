const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { identifier: id } = require('../clinical/clinical.validation');
const repository = require('./sheet-media.repository');
const { createMediaService } = require('./media.service');
const { image } = require('./media.validation');
const { MAX_BATCH_FILES } = require('./sheet-media.upload');
const { findRecordOwner } = require('../clinical/sheet-uas.repository');
const { staffHasVisit } = require('../clinical/sheet-lesions.repository');

const storageError = () => new HttpError(503, '9903', 'Image storage unavailable or deletion outcome requires reconciliation');
const denied = () => new HttpError(403, '3101', 'Permission denied');
const foreign = () => new HttpError(403, '3106', "Cannot access another user's data");

function createSheetMediaService(pool, storage, { warn = () => console.warn('Image storage reconciliation required') } = {}) {
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };
  const principalOf = (auth) => { if (!auth?.account_id || (!auth.patient_id && !auth.staff_id)) throw denied(); return String(auth.account_id); };
  const uploads = createMediaService(pool, storage, { warn });
  return {
    // img01: reuses the legacy upload (byte checks, writable-record check, storage outside the transaction, lost-commit recovery).
    // category -> phan_loai_muc_dich and description -> mo_ta_tep; question_id and non-image media_type have no column and are refused.
    async upload(auth, fields, file, encodedName) {
      principalOf(auth);
      if (Object.hasOwn(fields, 'question_id')) throw new HttpError(400, '2003', 'question_id is not supported');
      if (Object.hasOwn(fields, 'media_type') && fields.media_type !== 'image') throw new HttpError(400, '6002', 'Only image files are supported');
      if (Object.keys(fields).some((key) => !['medical_record_id', 'media_type', 'category', 'description'].includes(key))) throw new HttpError(400, '2003', 'Invalid parameter value');
      if (!file) throw new HttpError(400, '6001', 'Image file is required');
      if (fields.medical_record_id === undefined || fields.medical_record_id === '') throw new HttpError(400, '2001', 'Missing required parameter');
      const recordId = id(fields.medical_record_id);
      // Unlocked owner lookup first so the answer follows the Sheet's detailed codes; the legacy upload still re-checks scope and locks.
      const owner = await findRecordOwner(db(), recordId);
      if (!owner) throw new HttpError(404, '4001', 'Medical record not found');
      const isOwner = auth.patient_id && String(auth.patient_id) === owner.patient_id;
      const isAssigned = auth.staff_id && await staffHasVisit(db(), recordId, String(auth.staff_id));
      if (!isOwner && !isAssigned) throw auth.staff_id ? new HttpError(403, '3105', 'Doctor not assigned to this record') : foreign();
      const created = await uploads.upload(auth, recordId, file.buffer, file.mimetype, encodedName, {
        category: fields.category,
        description: fields.description,
      });
      return repository.findUploaded(db(), created.id);
    },
    // Sheet `POST /api/image-attachments/upload-multiple`: validates all files upfront and persists the batch atomically via uploadBatch.
    async uploadMultiple(auth, fields, files, encodeName) {
      const account = principalOf(auth);
      if (Object.hasOwn(fields, 'question_id')) throw new HttpError(400, '2003', 'question_id is not supported');
      if (Object.hasOwn(fields, 'media_type') && fields.media_type !== 'image') throw new HttpError(400, '6002', 'Only image files are supported');
      if (Object.keys(fields).some((key) => !['medical_record_id', 'user_id', 'media_type', 'category', 'description', 'blur_scores'].includes(key))) throw new HttpError(400, '2003', 'Invalid parameter value');
      if (Object.hasOwn(fields, 'user_id') && fields.user_id !== '') {
        if (id(fields.user_id) !== account) throw foreign();
      }
      if (!Array.isArray(files) || files.length === 0) throw new HttpError(400, '6001', 'Image file is required');
      if (files.length > MAX_BATCH_FILES) throw new HttpError(400, '6004', 'Exceeded maximum batch upload count');
      if (fields.medical_record_id === undefined || fields.medical_record_id === '') throw new HttpError(400, '2001', 'Missing required parameter');
      let parsedBlurScores = null;
      if (fields.blur_scores !== undefined && fields.blur_scores !== '') {
        try {
          parsedBlurScores = typeof fields.blur_scores === 'string' ? JSON.parse(fields.blur_scores) : fields.blur_scores;
        } catch {
          throw new HttpError(400, '2003', 'Invalid blur_scores');
        }
        if (!Array.isArray(parsedBlurScores) || parsedBlurScores.length !== files.length) {
          throw new HttpError(400, '2003', 'Invalid blur_scores');
        }
      }
      const recordId = id(fields.medical_record_id);
      for (const file of files) image(file.buffer, file.mimetype);
      const owner = await findRecordOwner(db(), recordId);
      if (!owner) throw new HttpError(404, '4001', 'Medical record not found');
      const isOwner = auth.patient_id && String(auth.patient_id) === owner.patient_id;
      const isAssigned = auth.staff_id && await staffHasVisit(db(), recordId, String(auth.staff_id));
      if (!isOwner && !isAssigned) throw auth.staff_id ? new HttpError(403, '3105', 'Doctor not assigned to this record') : foreign();
      if (!['draft', 'in_progress'].includes(owner.status)) throw new HttpError(409, owner.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
      const created = await uploads.uploadBatch(auth, recordId, files.map((file, idx) => ({
        buffer: file.buffer,
        mime: file.mimetype,
        encodedName: encodeName(file.originalname),
        ...(parsedBlurScores ? { blurScore: parsedBlurScores[idx] } : {}),
      })), {
        category: fields.category,
        description: fields.description,
      });
      const results = [];
      for (const item of created) results.push(await repository.findUploaded(db(), item.id));
      return results;
    },
    // Sheet `GET /api/image-attachments/view/:id`: authorized binary stream for a private image attachment.
    async view(auth, rawId) {
      const attachmentId = id(rawId);
      principalOf(auth);
      const row = await repository.findAttachmentForView(db(), attachmentId);
      if (!row) throw new HttpError(404, '6005', 'Image attachment not found');
      const isOwner = auth.patient_id && String(auth.patient_id) === row.patient_id;
      const isAssigned = auth.staff_id && await staffHasVisit(db(), row.record_id, String(auth.staff_id));
      if (!isOwner && !isAssigned) throw auth.staff_id ? new HttpError(403, '3105', 'Doctor not assigned to this record') : foreign();
      if (!storage) throw storageError();
      try { return await storage.download(row.locator); } catch { throw storageError(); }
    },
    // img03: a patient only sees their own account (checked before existence, so it does not reveal which accounts exist); staff see
    // only the uploads attached to records they may read.
    async listForUser(auth, rawUserId) {
      const userId = id(rawUserId), account = principalOf(auth);
      if (!auth.staff_id && account !== userId) throw foreign();
      if (!await repository.accountExists(db(), userId)) throw new HttpError(404, '3007', 'User account not found');
      return repository.listUserAttachments(db(), auth, userId);
    },
    // img05: only the uploader, only while the record is writable. Storage is checked first so a missing provider never removes a row whose
    // asset cannot be destroyed. A row still referenced elsewhere (anhchuptonthuong, RESTRICT) is kept. The asset is destroyed after COMMIT.
    async remove(auth, rawId) {
      const attachmentId = id(rawId), account = principalOf(auth);
      db();
      if (!storage) throw storageError();
      const locator = await withTransaction(pool, async (client) => {
        const row = await repository.lockAttachment(client, attachmentId);
        if (!row) throw new HttpError(404, '6005', 'Image attachment not found');
        if (row.uploader_id !== account) throw foreign();
        if (!['draft', 'in_progress'].includes(row.record_status)) throw new HttpError(409, row.record_status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
        // The configured provider must be able to destroy this exact asset, otherwise the row would be removed and the asset orphaned.
        if (!storage.owns(row.locator)) throw storageError();
        try { await repository.deleteAttachment(client, attachmentId); } catch (error) {
          if (['23503', '23001'].includes(error.code)) throw new HttpError(409, '2003', 'Image is still referenced by other data');
          throw error;
        }
        return row.locator;
      });
      try { await storage.destroyLocator(locator); } catch { warn(); throw storageError(); }
      return {};
    },
  };
}

module.exports = { createSheetMediaService };
