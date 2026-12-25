const { HttpError } = require('../../shared/errors');
const { pagination, keyword } = require('./clinical.validation');

const WORKLIST_STATUSES = ['all', 'pending', 'draft', 'in_progress', 'completed'];
const RECORD_TYPES = ['CAP', 'MAN', 'TUY_CHINH'];

function parseWorklistQuery(query = {}) {
  const allowedKeys = ['status', 'type', 'keyword', 'page', 'limit'];
  for (const key of Object.keys(query)) {
    if (!allowedKeys.includes(key)) {
      throw new HttpError(400, '2003', 'Invalid parameter value');
    }
  }
  const status = query.status === undefined || query.status === '' ? 'all' : query.status;
  if (typeof status !== 'string' || !WORKLIST_STATUSES.includes(status)) {
    throw new HttpError(400, '2003', 'Invalid worklist status filter');
  }
  const type = query.type === undefined || query.type === '' ? null : query.type;
  if (type !== null && (typeof type !== 'string' || !RECORD_TYPES.includes(type))) {
    throw new HttpError(400, '2003', 'Invalid record type filter');
  }
  const kw = keyword(query.keyword);
  const pageSpec = pagination({
    page: query.page,
    limit: query.limit === undefined ? '30' : query.limit,
  });
  return { status, type, keyword: kw, ...pageSpec };
}

function parseOmnisearchQuery(query = {}) {
  const allowedKeys = ['q'];
  for (const key of Object.keys(query)) {
    if (!allowedKeys.includes(key)) {
      throw new HttpError(400, '2003', 'Invalid parameter value');
    }
  }
  if (typeof query.q !== 'string') {
    throw new HttpError(400, '2003', 'Search query is required');
  }
  const q = query.q.trim();
  const len = [...q].length;
  if (len < 2 || len > 80) {
    throw new HttpError(400, '2003', 'Search query must be 2 to 80 characters');
  }
  return q;
}

module.exports = {
  WORKLIST_STATUSES,
  RECORD_TYPES,
  parseWorklistQuery,
  parseOmnisearchQuery,
};
