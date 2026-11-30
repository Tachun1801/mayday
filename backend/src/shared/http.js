const { HttpError } = require('./errors');
const { buildErrorLogEntry } = require('./request-log');

function notFound(_req, res) {
  res.status(404).json({ message: 'Route not found' });
}

function defaultLogger(entry) {
  console.error(JSON.stringify(entry));
}

function createErrorHandler({ logger = defaultLogger } = {}) {
  return function errorHandler(error, req, res, next) {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ code: '2007', message: 'Request body invalid', data: null });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Request body too large' });
    }
    if (error.expose === true && Number.isInteger(error.status) && ((error.status >= 400 && error.status < 500) || (error instanceof HttpError && error.status === 503 && ['9902', '9903'].includes(error.code)))) {
      if (error.status === 503 && typeof logger === 'function') {
        logger(buildErrorLogEntry(error, req, 503));
      }
      const body = { message: error.message, data: null };
      if (error.code) body.code = String(error.code);
      return res.status(error.status).json(body);
    }
    if (typeof logger === 'function') {
      logger(buildErrorLogEntry(error, req, 500));
    }
    return res.status(500).json({ code: '9901', message: 'Internal server error', data: null });
  };
}

const errorHandler = createErrorHandler();

module.exports = { notFound, errorHandler, createErrorHandler };
