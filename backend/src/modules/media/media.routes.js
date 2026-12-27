const express = require('express');
const { HttpError } = require('../../shared/errors');
const { createMediaService } = require('./media.service');
const { createAttachmentAiService } = require('../integrations/attachment-ai.service');
const { assertTreatingDoctorRole } = require('../clinical/record-access');
const { createCapacity } = require('./capacity');
const { MAX_IMAGE_BYTES, types } = require('./media.validation');
function paging(query) {
  const page = query.page ?? '1', limit = query.limit ?? '20';
  if (typeof page !== 'string' || !/^[1-9]\d*$/.test(page) || Number(page) > 1000000 || typeof limit !== 'string' || !/^[1-9]\d*$/.test(limit) || Number(limit) > 100) throw new HttpError(400, '2003', 'Invalid pagination');
  return { page: Number(page), limit: Number(limit), offset: (Number(page) - 1) * Number(limit) };
}
function decodeHeaderValue(raw) {
  if (raw === undefined || raw === null) return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
function createMediaRouter({ pool, mediaStorage, aiConfig = null, authenticate, authorize, capacity }) {
  const router = express.Router({ mergeParams: true }), service = createMediaService(pool, mediaStorage);
  const aiService = createAttachmentAiService({ pool, mediaStorage, aiConfig });
  const raw = express.raw({ type: Object.keys(types), limit: MAX_IMAGE_BYTES, inflate: false });
  const limiter = capacity ?? createCapacity(), leaseKey = limiter.leaseKey;
  const capacityGuard = limiter.middleware;
  const readCapacityGuard = limiter.readMiddleware ?? limiter.middleware;
  router.use(authenticate);
  router.get('/', authorize('media.read'), async (req, res) => {
    const data = await service.list(req.auth, req.params.id, paging(req.query));
    res.json({ code: '1000', message: 'OK', data });
  });
  router.post('/', authorize('media.write'), capacityGuard, (req, res, next) => {
    if (Object.keys(req.query).length) return next(new HttpError(400, '2003', 'Unexpected upload query parameters'));
    const normalizedMime = req.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!Object.hasOwn(types, normalizedMime) || (req.get('content-encoding') && req.get('content-encoding') !== 'identity')) return next(new HttpError(415, '6002', 'Unsupported image file format'));
    raw(req, res, (error) => next(error?.type === 'entity.too.large' ? new HttpError(413, '6003', 'Image file size exceeds limit') : error));
  }, async (req, res) => {
    const lease = req[leaseKey]; lease.running = true;
    try {
      const meta = {
        category: decodeHeaderValue(req.get('x-file-category')),
        description: decodeHeaderValue(req.get('x-file-description')),
        blurScore: req.get('x-file-blur-score'),
      };
      const normalizedMime = req.get('content-type').split(';')[0].trim().toLowerCase();
      const data = await service.upload(req.auth, req.params.id, req.body, normalizedMime, req.get('x-file-name'), meta);
      res.status(201).json({ code: '1000', message: 'OK', data });
    } finally { lease.running = false; if (lease.finished) lease.release(); }
  });
  router.get('/:attachmentId/content', authorize('media.read'), readCapacityGuard, async (req, res) => {
    const lease = req[leaseKey]; lease.running = true;
    try {
      const result = await service.download(req.auth, req.params.id, req.params.attachmentId);
      res.set('Content-Type', result.mime);
      res.set('Cache-Control', 'private, no-store');
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Content-Security-Policy', "default-src 'none'; sandbox");
      res.set('Content-Disposition', 'inline');
      res.send(result.buffer);
    } finally { lease.running = false; if (lease.finished) lease.release(); }
  });
  const requireDoctor = (req, _res, next) => {
    if (!req.auth?.staff_id) return next(new HttpError(403, '3103', 'Doctor role required'));
    try {
      assertTreatingDoctorRole(req.auth);
    } catch (error) {
      return next(error);
    }
    return next();
  };
  router.post('/:attachmentId/ai-analyze', requireDoctor, authorize('records.write'), authorize('media.read'), capacityGuard, async (req, res, next) => {
    const lease = req[leaseKey]; lease.running = true;
    try {
      const result = await aiService.analyzeAttachment(req.auth, req.params.id, req.params.attachmentId, req.body);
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
    } catch (error) {
      next(error);
    } finally {
      lease.running = false;
      if (lease.finished) lease.release();
    }
  });
  return router;
}
module.exports = { createMediaRouter };
