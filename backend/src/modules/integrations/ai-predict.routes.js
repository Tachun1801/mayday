const { Router } = require('express');
const multer = require('multer');
const { HttpError } = require('../../shared/errors');
const { MAX_IMAGE_BYTES, types } = require('../media/media.validation');
const { createCapacity } = require('../media/capacity');
const { assertTreatingDoctorRole } = require('../clinical/record-access');
const { createAiPredictService } = require('./ai-predict.service');

function parsePredictMultipart() {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 4, fieldSize: 256, parts: 6 },
    fileFilter(_req, file, callback) {
      if (!['image', 'file'].includes(file.fieldname)) {
        return callback(new HttpError(400, '2003', 'Unexpected multipart file field'));
      }
      if (!Object.hasOwn(types, file.mimetype)) {
        return callback(new HttpError(415, '6002', 'Unsupported image file format'));
      }
      return callback(null, true);
    },
  }).any();

  return (req, res, next) => {
    if (Object.keys(req.query).length) {
      return next(new HttpError(400, '2003', 'Unexpected query parameters'));
    }
    const contentType = req.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (contentType !== 'multipart/form-data') {
      return next(new HttpError(415, '6002', 'Multipart form-data required'));
    }
    return parser(req, res, (error) => {
      if (!error) return next();
      if (error instanceof HttpError) return next(error);
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, '6003', 'Image file size exceeds limit'));
        return next(new HttpError(400, '2003', 'Invalid multipart payload'));
      }
      return next(new HttpError(400, '2003', 'Invalid multipart payload'));
    });
  };
}

function createAiPredictRouter({ aiConfig = null, authenticate, authorize, capacity }) {
  if (typeof authorize !== 'function') {
    throw new Error('AI predict router requires authorize middleware');
  }
  const service = createAiPredictService(aiConfig);
  const limiter = capacity ?? createCapacity();
  const leaseKey = limiter.leaseKey;
  const router = Router();
  const requireDoctor = (req, _res, next) => {
    if (!req.auth?.staff_id) return next(new HttpError(403, '3103', 'Doctor role required'));
    try {
      assertTreatingDoctorRole(req.auth);
    } catch (error) {
      return next(error);
    }
    return next();
  };

  router.use(authenticate);

  router.post(
    '/predict/image',
    requireDoctor,
    authorize('records.write'),
    authorize('media.read'),
    limiter.middleware,
    parsePredictMultipart(),
    async (req, res) => {
    const lease = req[leaseKey];
    lease.running = true;
    try {
      const file = Array.isArray(req.files) ? req.files[0] : null;
      const result = await service.predictImage(req.body ?? {}, file);
      if (result.kind === 'image') {
        res.set('Content-Type', result.mime);
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Content-Security-Policy', "default-src 'none'; sandbox");
        res.set('Content-Disposition', 'inline');
        res.send(result.buffer);
        return;
      }
      res.json({ code: '1000', message: 'OK', data: result.data });
    } finally {
      lease.running = false;
      if (lease.finished) lease.release();
    }
  });

  return router;
}

module.exports = { createAiPredictRouter };
