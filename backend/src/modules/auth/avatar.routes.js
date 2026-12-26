const { Router } = require('express');
const multer = require('multer');
const { HttpError } = require('../../shared/errors');
const { MAX_IMAGE_BYTES, types } = require('../media/media.validation');

const fileFilter = (_req, file, done) => (
  Object.hasOwn(types, file.mimetype)
    ? done(null, true)
    : done(new HttpError(415, '6002', 'Unsupported image file format'))
);

const avatarUploadParser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 2, fieldSize: 512, parts: 4, fieldNameSize: 64 },
  fileFilter,
}).fields([{ name: 'avatar', maxCount: 1 }, { name: 'file', maxCount: 1 }]);

function parseAvatarMultipart(req, res, next) {
  if (Object.keys(req.query).length) return next(new HttpError(400, '2003', 'Unexpected upload query parameters'));
  if (!req.is('multipart/form-data')) return next(new HttpError(415, '6002', 'multipart/form-data is required'));
  if (req.get('content-encoding') && req.get('content-encoding') !== 'identity') {
    return next(new HttpError(415, '6002', 'Unsupported content encoding'));
  }
  return avatarUploadParser(req, res, (error) => {
    if (!error) return next();
    if (error instanceof HttpError) return next(error);
    if (error.name === 'MulterError') {
      if (error.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, '6003', 'Image file size exceeds limit'));
      if (['LIMIT_FILE_COUNT', 'LIMIT_FIELD_COUNT', 'LIMIT_UNEXPECTED_FILE', 'LIMIT_PART_COUNT'].includes(error.code)) {
        return next(new HttpError(400, '2003', 'Invalid avatar upload fields'));
      }
    }
    return next(new HttpError(400, '2007', 'Request body invalid'));
  });
}

function sendBinaryImage(res, { buffer, mime }) {
  res.set({
    'Content-Type': mime,
    'Content-Length': String(buffer.length),
    'Cache-Control': 'private, no-store',
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  res.status(200).end(buffer);
}

function createAvatarRouters({ service, authenticate, capacity }) {
  const writeGuard = capacity ? [capacity.middleware] : [];
  const readGuard = capacity ? [capacity.readMiddleware ?? capacity.middleware] : [];
  const run = (req, work) => (capacity ? capacity.hold(req, work) : work());

  const profileAvatar = Router();
  profileAvatar.use(authenticate);

  const handleUpload = async (req, res) => {
    const file = req.files?.avatar?.[0] ?? req.files?.file?.[0] ?? null;
    const data = await run(req, () => service.uploadOwn(req.auth, file));
    res.status(200).json({ code: '1000', message: 'OK', data });
  };

  profileAvatar.get('/', ...readGuard, async (req, res) => {
    sendBinaryImage(res, await run(req, () => service.streamOwn(req.auth)));
  });
  profileAvatar.put('/', ...writeGuard, parseAvatarMultipart, handleUpload);
  profileAvatar.post('/', ...writeGuard, parseAvatarMultipart, handleUpload);
  profileAvatar.delete('/', async (req, res) => {
    res.status(200).json({ code: '1000', message: 'OK', data: await service.removeOwn(req.auth) });
  });

  const userAvatar = Router();
  userAvatar.use(authenticate);
  userAvatar.get('/:id/avatar', ...readGuard, async (req, res) => {
    sendBinaryImage(res, await run(req, () => service.streamUser(req.auth, req.params.id)));
  });

  return { profileAvatar, userAvatar };
}

module.exports = { createAvatarRouters };
