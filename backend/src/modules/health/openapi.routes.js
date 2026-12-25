const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { HttpError } = require('../../shared/errors');

const DEFAULT_OPENAPI_PATH = path.resolve(__dirname, '../../../../doc/openapi.json');
const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

function summarizeOpenApi(spec) {
  const paths = spec?.paths && typeof spec.paths === 'object' ? spec.paths : {};
  const tagCounts = new Map();
  for (const pathItem of Object.values(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    for (const [method, op] of Object.entries(pathItem)) {
      if (!HTTP_METHODS.has(method.toLowerCase()) || !op || typeof op !== 'object') continue;
      const tags = Array.isArray(op.tags) && op.tags.length > 0 ? op.tags : ['Khác'];
      for (const tag of tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
  }
  const tagsSummary = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  return {
    info: {
      openapi: spec?.openapi || '3.0.3',
      title: spec?.info?.title || 'DrMayDay API',
      version: spec?.info?.version || '1.0.0',
      description: spec?.info?.description || null,
    },
    total_paths: Object.keys(paths).length,
    tags_summary: tagsSummary,
    paths,
  };
}

function createOpenApiRouter({ authenticate, openApiPath = DEFAULT_OPENAPI_PATH } = {}) {
  const router = express.Router();
  let cachedMtimeMs = null;
  let cachedPayload = null;

  function loadSummary() {
    try {
      const stat = fs.statSync(openApiPath);
      if (cachedPayload && cachedMtimeMs === stat.mtimeMs) {
        return cachedPayload;
      }
      const raw = fs.readFileSync(openApiPath, 'utf8');
      const parsed = JSON.parse(raw);
      cachedPayload = summarizeOpenApi(parsed);
      cachedMtimeMs = stat.mtimeMs;
      return cachedPayload;
    } catch {
      throw new HttpError(503, '9903', 'OpenAPI contract file unavailable');
    }
  }

  router.get('/openapi.json', authenticate, (req, res, next) => {
    try {
      if (!req.auth?.staff_id) {
        throw new HttpError(403, '3101', 'Permission denied');
      }
      const data = loadSummary();
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createOpenApiRouter, summarizeOpenApi };
