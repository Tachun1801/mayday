const { HttpError } = require('./errors');
const { buildErrorLogEntry } = require('./request-log');
const { publicCode } = require('./response-codes');

// Fallback for exposed errors that carry no business code (for example body-parser 415/charset errors).
const STATUS_CODES = { 400: '1004', 401: '9998', 403: '1009', 404: '9992', 409: '1010', 413: '1004', 415: '1003', 429: '1009', 503: '1001' };
const statusCode = (status) => STATUS_CODES[status] ?? (status >= 500 ? '9999' : '1004');

function notFound(_req, res) {
  res.status(404).json({ code: publicCode('4001'), message: 'Route not found', data: null });
}

function defaultLogger(entry) {
  console.error(JSON.stringify(entry));
}

function createErrorHandler({ logger = defaultLogger } = {}) {
  return function errorHandler(error, req, res, next) {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ code: publicCode('2007'), message: 'Request body invalid', data: null });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ code: publicCode('2003'), message: 'Request body too large', data: null });
    }
    const isAllowed5xx = error instanceof HttpError
      && ((error.status === 503 && ['9002', '9902', '9903'].includes(error.code))
        || (error.status === 502 && error.code === '9001'));
    if (error.expose === true && Number.isInteger(error.status) && ((error.status >= 400 && error.status < 500) || isAllowed5xx)) {
      if (error.status >= 500 && typeof logger === 'function') {
        logger(buildErrorLogEntry(error, req, error.status));
      }
      const body = { message: error.message, data: null };
      body.code = /^\d{4}$/.test(String(error.code ?? '')) ? publicCode(error.code) : statusCode(error.status);
      return res.status(error.status).json(body);
    }
    if (typeof logger === 'function') {
      logger(buildErrorLogEntry(error, req, 500));
    }
    return res.status(500).json({ code: publicCode('9901'), message: 'Internal server error', data: null });
  };
}

const errorHandler = createErrorHandler();

module.exports = { notFound, errorHandler, createErrorHandler };
