// Slide 6 (UAS7) adapter routes. Layers: controller -> service -> repository.
// Mapping decision (owner delegated, 2026-12-07): iss7 -> diem_ngua_iss and hss7 -> diem_san_phu_hss, matched by name and by the standard
// meaning (ISS = itch severity, HSS = hive severity); the slide's own gloss is inconsistent. `note` and `created_at` have no column:
// note is refused, created_at is not returned. See doc/slide-gaps.md.
const { Router } = require('express');
const { createSheetUasService } = require('./sheet-uas.service');
const { createSheetUasController } = require('./sheet-uas.controller');

function createSheetUasRouter({ pool, authenticate, authorize }) {
  const controller = createSheetUasController(createSheetUasService(pool));
  const router = Router();
  router.use(authenticate);
  router.get('/eligibility', authorize('uas.read'), controller.eligibility);
  router.get('/patient/:patient_id', authorize('uas.read'), controller.history);
  router.get('/week/:patient_id', authorize('uas.read'), controller.week);
  router.post('/', authorize('uas.write'), controller.create);
  return router;
}

module.exports = { createSheetUasRouter };
