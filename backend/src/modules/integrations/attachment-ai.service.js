const { HttpError } = require('../../shared/errors');
const { isBigintId } = require('../../shared/ids');
const { assertTreatingDoctorRole } = require('../clinical/record-access');
const mediaRepository = require('../media/media.repository');
const { createAiPredictService, parseItchSeverity } = require('./ai-predict.service');

const AI_MEDICAL_DISCLAIMER = 'Kết quả AI chỉ mang tính tham khảo hỗ trợ lâm sàng, không thay thế chẩn đoán và quyết định điều trị của bác sĩ.';

function validateId(value) {
  if (!isBigintId(value)) throw new HttpError(400, '2003', 'Invalid identifier');
  return String(value);
}

function validateAnalyzeBody(body) {
  if (body === undefined || body === null) return { itch_severity: null };
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, '2003', 'Invalid request body');
  }
  const unknownKeys = Object.keys(body).filter((key) => key !== 'itch_severity');
  if (unknownKeys.length > 0) {
    throw new HttpError(400, '2003', 'Unexpected parameter');
  }
  return { itch_severity: parseItchSeverity(body.itch_severity) };
}

function createAttachmentAiService({ pool, mediaStorage, aiConfig = null } = {}) {
  const predictor = createAiPredictService(aiConfig);
  const predictUrl = aiConfig?.predictUrl || null;
  const fetchImpl = aiConfig?.fetchImpl || globalThis.fetch;

  return {
    async analyzeAttachment(principal, rawRecordId, rawAttachmentId, body) {
      if (!principal?.staff_id) throw new HttpError(403, '3103', 'Doctor role required');
      assertTreatingDoctorRole(principal);
      const recordId = validateId(rawRecordId);
      const attachmentId = validateId(rawAttachmentId);
      const { itch_severity } = validateAnalyzeBody(body);

      if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
      const row = await mediaRepository.attachment(pool, principal, recordId, attachmentId);
      if (!row) {
        throw new HttpError(404, '6005', 'Image attachment not found');
      }

      // Fail fast when AI inference is not configured before downloading private bytes from storage.
      if (!predictUrl || typeof fetchImpl !== 'function') {
        throw new HttpError(503, '9002', 'AI inference service is not configured');
      }
      if (!mediaStorage) {
        throw new HttpError(503, '9903', 'Image storage unavailable');
      }

      let downloaded;
      try {
        downloaded = await mediaStorage.download(row.locator);
      } catch {
        throw new HttpError(503, '9903', 'Image storage unavailable');
      }

      const fields = itch_severity === null ? {} : { itch_severity };
      const result = await predictor.predictImage(fields, {
        buffer: downloaded.buffer,
        mimetype: downloaded.mime,
      });

      if (result.kind === 'image') {
        return result;
      }
      return {
        kind: 'json',
        data: {
          attachment_id: attachmentId,
          disclaimer: AI_MEDICAL_DISCLAIMER,
          prediction: result.data,
        },
      };
    },
  };
}

module.exports = {
  AI_MEDICAL_DISCLAIMER,
  createAttachmentAiService,
};
