// Slide 7 (prescriptions) adapter: POST /api/v1/prescriptions. Layers: controller -> service -> repository.
// lab01 (POST /lab-requests) and lab02 (GET /lab-results/:record_id) are NOT built: the DB has no lab request/item/result tables (doc/slide-gaps.md).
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
