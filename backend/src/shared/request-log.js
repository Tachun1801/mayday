const { randomUUID } = require('node:crypto');

const REQUEST_ID_SYMBOL = Symbol.for('mayday.requestId');
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const ALLOWED_ERROR_NAMES = new Set([
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'AggregateError', 'HttpError', 'DatabaseError',
]);
const SAFE_CODE = /^(?:[0-9]{4}|[0-9A-Z]{5}|E[A-Z0-9_]{1,24})$/;
const STATIC_SEGMENTS = new Set([
  'api', 'v1', 'auth', 'login', 'signup', 'me', 'change-password', 'refresh-token', 'logout', 'profile',
  'forgot-password', 'verify-otp', 'reset-password',
  'admin', 'staff', 'accounts', 'users', 'sessions', 'roles', 'permissions', 'role_permissions', 'create-staff',
  'patients', 'doctor', 'search', 'first-contact', 'lookup', 'intakes', 'patient-consultations', 'queue', 'accept',
  'medical-records', 'medical_records', 'all', 'summary', 'history', 'visits', 'content', 'status', 'clinical', 'details',
  'classify-questions', 'answers',
  'personal-history', 'previous-episodes', 'allergy-context', 'infections',
  'vitals', 'acute-lesions', 'chronic-lesions',
  'labs', 'lab-requests', 'lab-results', 'catalog', 'items', 'link-result',
  'prescriptions', 'record', 'cancel', 'lesions', 'locations', 'photos', 'attachments', 'image-attachments', 'upload', 'upload-multiple', 'view', 'user',
  'lesion-episodes', 'my', 'lesion-locations', 'lesion-photos', 'episode', 'location', 'milestone',
  'notifications', 'register_token', 'read-all', 'read',
  'templates', 'types', 'sections', 'questions', 'publish',
  'uas', 'uas-cycles', 'uas-assessments', 'uas7-scores', 'eligibility', 'patient', 'week', 'aas', 'proms', 'provocation-tests', 'red-flag-screenings', 'daily',
  'facilities', 'branches', 'departments', 'rooms',
  'catalogs', 'drugs', 'wheal-characteristics', 'provocation-types', 'health', 'db',
]);

function maskSegment(segment) {
  if (!segment) return '';
  if (/^:[a-zA-Z][a-zA-Z0-9_]*$/.test(segment)) return `/${segment}`;
  return STATIC_SEGMENTS.has(segment) ? `/${segment}` : '/:param';
}

function sanitizeRouteTemplate(req) {
  const routePath = typeof req?.route?.path === 'string' ? req.route.path : '';
  if (!routePath) return 'unmatched';
  let prefix = typeof req?.baseUrl === 'string' ? req.baseUrl : '';
  if (!prefix && typeof req?.originalUrl === 'string') {
    const cleanPath = req.originalUrl.split('?')[0];
    const routeSegments = routePath.split('/').filter(Boolean).length;
    const allSegments = cleanPath.split('/').filter(Boolean);
    if (allSegments.length >= routeSegments) {
      prefix = '/' + allSegments.slice(0, allSegments.length - routeSegments).join('/');
    }
  }
  const combined = `${prefix === '/' ? '' : prefix}${routePath}`;
  const masked = combined.split('/').filter(Boolean).map(maskSegment).join('');
  return masked || '/';
}

function createRequestLogMiddleware({ createId = randomUUID } = {}) {
  return (req, _res, next) => {
    req[REQUEST_ID_SYMBOL] = String(createId());
    next();
  };
}

function buildErrorLogEntry(error, req, status = 500) {
  const requestId = typeof req?.[REQUEST_ID_SYMBOL] === 'string' && req[REQUEST_ID_SYMBOL]
    ? req[REQUEST_ID_SYMBOL]
    : randomUUID();
  const method = ALLOWED_METHODS.has(req?.method) ? req.method : 'OTHER';
  const name = typeof error?.name === 'string' && ALLOWED_ERROR_NAMES.has(error.name) ? error.name : 'Error';
  const rawCode = error?.code != null ? String(error.code) : '';
  const code = SAFE_CODE.test(rawCode) ? rawCode : null;
  return {
    request_id: requestId,
    method,
    route: sanitizeRouteTemplate(req),
    status,
    error_name: name,
    error_code: code,
  };
}

module.exports = {
  REQUEST_ID_SYMBOL,
  createRequestLogMiddleware,
  buildErrorLogEntry,
  sanitizeRouteTemplate,
};
