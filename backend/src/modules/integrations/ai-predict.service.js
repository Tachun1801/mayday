const { HttpError } = require('../../shared/errors');
const { MAX_IMAGE_BYTES, image } = require('../media/media.validation');
const { boundedBody } = require('../media/cloudinary.client');

const MAX_JSON_BYTES = 256 * 1024;
const ALLOWED_UPSTREAM_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function parseItchSeverity(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'boolean') {
    throw new HttpError(400, '9003', 'Invalid itch_severity; expected integer 0..3');
  }
  const text = String(raw).trim();
  if (!/^[0-3]$/.test(text)) {
    throw new HttpError(400, '9003', 'Invalid itch_severity; expected integer 0..3');
  }
  return Number(text);
}

function createAiPredictService(aiConfig = null) {
  const fetchImpl = aiConfig?.fetchImpl || globalThis.fetch;
  const predictUrl = aiConfig?.predictUrl || null;
  const timeoutMs = aiConfig?.timeoutMs || 5000;

  return {
    async predictImage(fields = {}, file = null) {
      const unknownKeys = Object.keys(fields).filter((k) => k !== 'itch_severity');
      if (unknownKeys.length > 0) {
        throw new HttpError(400, '2003', 'Invalid parameter value');
      }
      const itchSeverity = parseItchSeverity(fields.itch_severity);
      if (!file || !Buffer.isBuffer(file.buffer)) {
        throw new HttpError(400, '6001', 'Image file is required');
      }
      const info = image(file.buffer, file.mimetype);

      if (!predictUrl || typeof fetchImpl !== 'function') {
        throw new HttpError(503, '9002', 'AI inference service is not configured');
      }

      const upstreamForm = new FormData();
      upstreamForm.append('image', new Blob([file.buffer], { type: info.mime }), `lesion.${info.format}`);
      if (itchSeverity !== null) {
        upstreamForm.append('itch_severity', String(itchSeverity));
      }

      let response;
      try {
        response = await fetchImpl(predictUrl, {
          method: 'POST',
          body: upstreamForm,
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new HttpError(502, '9001', 'AI inference request failed');
      }

      if (!response || !response.ok) {
        await response?.body?.cancel?.().catch(() => {});
        throw new HttpError(502, '9001', 'AI inference request failed');
      }

      const contentType = (response.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
      if (ALLOWED_UPSTREAM_IMAGES.has(contentType)) {
        let buffer;
        try {
          buffer = await boundedBody(response, MAX_IMAGE_BYTES);
        } catch {
          throw new HttpError(502, '9001', 'AI inference response exceeded size limit');
        }
        try {
          const verified = image(buffer, contentType);
          return { kind: 'image', mime: verified.mime, buffer };
        } catch {
          throw new HttpError(502, '9001', 'Invalid AI inference image response');
        }
      }

      if (contentType !== 'application/json' && !contentType.endsWith('+json')) {
        await response?.body?.cancel?.().catch(() => {});
        throw new HttpError(502, '9001', 'Invalid AI inference response');
      }

      let rawJson;
      try {
        rawJson = (await boundedBody(response, MAX_JSON_BYTES)).toString('utf8');
        return { kind: 'json', data: JSON.parse(rawJson) };
      } catch {
        throw new HttpError(502, '9001', 'Invalid AI inference response');
      }
    },
  };
}

module.exports = {
  parseItchSeverity,
  createAiPredictService,
};
