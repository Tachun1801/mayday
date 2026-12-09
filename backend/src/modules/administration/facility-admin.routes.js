// Slide 4 (topology) adapter: /branches, /departments, /rooms with the Sheet's field names.
// Admin-only (accounts.read|write) and not limited to the caller's branch, as the slide describes a multi-branch hospital.
// The legacy /facilities routes (own-branch scope for clinical staff) are unchanged.
const { Router } = require('express');
const { HttpError } = require('../../shared/errors');
const { createFacilityService } = require('./facility.service');
const { createFacilityController } = require('./facility-admin.controller');

function createFacilityAdminRouters({ pool, authenticate, authorize }) {
  const service = createFacilityService(pool);
  const staffOnly = (req, _res, next) => (req.auth?.staff_id ? next() : next(new HttpError(403, '3101', 'Permission denied')));

  function build(kind) {
    const controller = createFacilityController(service, kind);
    const router = Router();
    router.use(authenticate, staffOnly);
    router.get('/', authorize('accounts.read'), controller.list);
    router.get('/:id', authorize('accounts.read'), controller.get);
    router.post('/', authorize('accounts.write'), controller.create);
    router.put('/:id', authorize('accounts.write'), controller.update);
    router.delete('/:id', authorize('accounts.write'), controller.remove);
    return router;
  }
  return { branches: build('branches'), departments: build('departments'), rooms: build('rooms') };
}

module.exports = { createFacilityAdminRouters };
