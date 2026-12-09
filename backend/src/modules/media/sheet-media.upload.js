// img01 multipart parsing. Runs after authenticate, authorize and the shared capacity guard, so buffered work is bounded before any body is read.
const multer = require('multer');
const { HttpError } = require('../../shared/errors');
const { MAX_IMAGE_BYTES, types } = require('./media.validation');

const FILE_FIELD = 'file';
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 8, fieldSize: 1024, parts: 12, fieldNameSize: 64 },
  fileFilter: (_req, file, done) => (Object.hasOwn(types, file.mimetype) ? done(null, true) : done(new HttpError(415, '6002', 'Unsupported image file format'))),
}).single(FILE_FIELD);

const MULTER_ERRORS = {
  LIMIT_FILE_SIZE: () => new HttpError(413, '6003', 'Image file size exceeds limit'),
  LIMIT_FILE_COUNT: () => new HttpError(400, '2003', 'Only one file may be uploaded at a time'),
  LIMIT_UNEXPECTED_FILE: () => new HttpError(400, '2003', 'Unexpected file field'),
};

function upload(req, res, next) {
  if (Object.keys(req.query).length) return next(new HttpError(400, '2003', 'Unexpected upload query parameters'));
  if (!req.is('multipart/form-data')) return next(new HttpError(415, '6002', 'multipart/form-data is required'));
  if (req.get('content-encoding') && req.get('content-encoding') !== 'identity') return next(new HttpError(415, '6002', 'Unsupported content encoding'));
  return parser(req, res, (error) => {
    if (!error) return next();
    if (error instanceof HttpError) return next(error);
    if (error.name === 'MulterError') return next((MULTER_ERRORS[error.code] ?? (() => new HttpError(400, '2007', 'Request body invalid')))());
    return next(new HttpError(400, '2007', 'Request body invalid'));
  });
}

// busboy reads quoted filenames as latin1, so UTF-8 names (Vietnamese) arrive mangled; undo that unless it does not round-trip.
function originalName(raw) {
  if (typeof raw !== 'string' || !raw) return undefined;
  const decoded = Buffer.from(raw, 'latin1').toString('utf8');
  return encodeURIComponent(decoded.includes('�') ? raw : decoded);
}

module.exports = { upload, originalName, FILE_FIELD };
