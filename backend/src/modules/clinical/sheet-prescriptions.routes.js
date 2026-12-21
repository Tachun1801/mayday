// Slide 7 (prescriptions) adapter: POST /api/v1/prescriptions. Layers: controller -> service -> repository.
// lab01/lab02 live in sheet-labs.routes.js (catalog-code based, not the Sheet's free-text shape; see doc/slide-gaps.md).
const { Router } = require('express');
const { createSheetPrescriptionService } = require('./sheet-prescriptions.service');
const { createSheetPrescriptionController } = require('./sheet-prescriptions.controller');

function createSheetPrescriptionRouter({ pool, authenticate, authorize }) {
  const controller = createSheetPrescriptionController(createSheetPrescriptionService(pool));
  const router = Router();
  router.use(authenticate);
  router.post('/', authorize('records.write'), controller.create);
  return router;
}

module.exports = { createSheetPrescriptionRouter };
