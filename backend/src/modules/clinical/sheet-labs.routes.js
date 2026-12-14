const { Router } = require('express');
const { HttpError } = require('../../shared/errors');
const { createSheetLabService } = require('./sheet-labs.service');
const { createSheetLabControllers } = require('./sheet-labs.controller');

function createSheetLabRouters({ pool, authenticate, authorize }) {
  const controller = createSheetLabControllers(createSheetLabService(pool));
  const staffOnly = (req, _res, next) => (req.auth?.staff_id ? next() : next(new HttpError(403, '3103', 'Doctor role required')));
  const anyone = (req, _res, next) => (req.auth?.staff_id || req.auth?.patient_id ? next() : next(new HttpError(403, '3101', 'Permission denied')));

  const requests = Router();
  requests.use(authenticate);
  requests.get('/catalog', anyone, authorize('labs.read'), controller.listCatalog);
  requests.post('/', staffOnly, authorize('records.write'), controller.create);
  requests.patch('/:id/cancel', staffOnly, authorize('records.write'), controller.cancelRequest);
  requests.patch('/:id/items/:code/cancel', staffOnly, authorize('records.write'), controller.cancelItem);
  requests.post('/:id/link-result', staffOnly, authorize('records.write'), controller.linkResult);

  const results = Router();
  results.use(authenticate);
  results.get('/:record_id', anyone, authorize('labs.read'), controller.getResults);

  return { requests, results };
}

module.exports = { createSheetLabRouters };
