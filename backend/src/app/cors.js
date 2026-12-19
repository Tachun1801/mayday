const { publicCode } = require('../shared/response-codes');
// Browser access only. Authentication and resource authorization still run on requests.
function corsMiddleware(origins = []) {
  const allowed = new Set(origins);
  const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];
  const headers = ['authorization', 'content-type', 'x-file-name', 'x-file-category', 'x-file-description', 'x-file-blur-score'];
  return (req, res, next) => {
    res.vary('Origin');
    const origin = req.get('origin');
    if (!origin) return next();
    if (!allowed.has(origin)) {
      if (req.method === 'OPTIONS') return res.status(403).json({ code: publicCode('3101'), message: 'Origin not allowed', data: null });
      // Like standard CORS middleware, omit permission headers for other origins.
      // This preserves same-origin development requests through the Vite proxy.
      return next();
    }
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Expose-Headers', 'Retry-After');
    if (req.method !== 'OPTIONS') return next();
    res.vary('Access-Control-Request-Method');
    res.vary('Access-Control-Request-Headers');
    const requestedHeaders = (req.get('access-control-request-headers') || '').split(',')
      .map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (!methods.includes(req.get('access-control-request-method')) ||
        requestedHeaders.some((header) => !headers.includes(header))) {
      return res.status(403).json({ code: publicCode('3101'), message: 'CORS request not allowed', data: null });
    }
    res.set('Access-Control-Allow-Methods', methods.join(', '));
    res.set('Access-Control-Allow-Headers', headers.join(', '));
    return res.status(204).end();
  };
}

module.exports = { corsMiddleware };
