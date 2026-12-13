// img01 & upload-multiple multipart parsing. Runs after authenticate, authorize and the shared capacity guard, so buffered work is bounded before any body is read.
const multer = require('multer');
const { HttpError } = require('../../shared/errors');
const { MAX_IMAGE_BYTES, types } = require('./media.validation');

const FILE_FIELD = 'file';
const MULTI_FILE_FIELD = 'images';
const MAX_BATCH_FILES = 10;

const fileFilter = (_req, file, done) => (Object.hasOwn(types, file.mimetype) ? done(null, true) : done(new HttpError(415, '6002', 'Unsupported image file format')));

const singleParser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 8, fieldSize: 1024, parts: 12, fieldNameSize: 64 },
  fileFilter,
}).single(FILE_FIELD);

const multiParser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_BATCH_FILES, fields: 8, fieldSize: 1024, parts: 30, fieldNameSize: 64 },
  fileFilter,
}).array(MULTI_FILE_FIELD, MAX_BATCH_FILES);

function createUploadMiddleware(parser, { multi = false } = {}) {
  return function handleUpload(req, res, next) {
    if (Object.keys(req.query).length) return next(new HttpError(400, '2003', 'Unexpected upload query parameters'));
    if (!req.is('multipart/form-data')) return next(new HttpError(415, '6002', 'multipart/form-data is required'));
    if (req.get('content-encoding') && req.get('content-encoding') !== 'identity') return next(new HttpError(415, '6002', 'Unsupported content encoding'));
    return parser(req, res, (error) => {
      if (!error) return next();
      if (error instanceof HttpError) return next(error);
      if (error.name === 'MulterError') {
        if (error.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, '6003', 'Image file size exceeds limit'));
        if (multi && (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_PART_COUNT' || (error.code === 'LIMIT_UNEXPECTED_FILE' && error.field === MULTI_FILE_FIELD))) {
          return next(new HttpError(400, '6004', 'Exceeded maximum batch upload count'));
        }
        if (error.code === 'LIMIT_FILE_COUNT') return next(new HttpError(400, '2003', 'Only one file may be uploaded at a time'));
        if (error.code === 'LIMIT_FIELD_COUNT') return next(new HttpError(400, '2003', 'Too many form fields'));
        if (error.code === 'LIMIT_UNEXPECTED_FILE') return next(new HttpError(400, '2003', 'Unexpected file field'));
        return next(new HttpError(400, '2007', 'Request body invalid'));
      }
      return next(new HttpError(400, '2007', 'Request body invalid'));
    });
  };
}

const upload = createUploadMiddleware(singleParser);
const uploadMultiple = createUploadMiddleware(multiParser, { multi: true });

// busboy reads quoted filenames as latin1, so UTF-8 names (Vietnamese) arrive mangled; undo that unless it does not round-trip.
function originalName(raw) {
  if (typeof raw !== 'string' || !raw) return undefined;
  const decoded = Buffer.from(raw, 'latin1').toString('utf8');
  return encodeURIComponent(decoded.includes('�') ? raw : decoded);
}

module.exports = { upload, uploadMultiple, originalName, FILE_FIELD, MULTI_FILE_FIELD, MAX_BATCH_FILES };
