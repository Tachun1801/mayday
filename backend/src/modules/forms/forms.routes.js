const { Router } = require('express');
const { HttpError } = require('../../shared/errors');
const { createFormsService } = require('./forms.service');
const { createFormsController } = require('./forms.controller');

const denied = () => new HttpError(403, '3101', 'Permission denied');

function createFormsRouter({ pool, authenticate, authorize }) {
  const controller = createFormsController(createFormsService(pool));
  const staffOnly = (req, _res, next) => (req.auth?.staff_id ? next() : next(denied()));

  const router = Router();
  router.use(authenticate, staffOnly);

  // Static and multi-segment routes MUST precede /:id.
  router.get('/types', authorize('catalogs.read'), controller.listTypes);
  router.get('/all', authorize('catalogs.read'), controller.listTemplates);
  router.get('/', authorize('catalogs.read'), controller.listTemplates);
  router.post('/', authorize('catalogs.write'), controller.createTemplate);

  router.put('/sections/:id', authorize('catalogs.write'), controller.updateSection);
  router.delete('/sections/:id', authorize('catalogs.write'), controller.deleteSection);
  router.post('/sections/:section_id/questions', authorize('catalogs.write'), controller.createQuestion);
  router.put('/questions/:id', authorize('catalogs.write'), controller.updateQuestion);
  router.delete('/questions/:id', authorize('catalogs.write'), controller.deleteQuestion);

  router.post('/:template_id/sections', authorize('catalogs.write'), controller.createSection);
  router.post('/:template_id/publish', authorize('catalogs.write'), controller.publishTemplate);
  router.post('/:template_id/retire', authorize('catalogs.write'), controller.retireTemplate);
  router.patch('/:id/visibility', authorize('catalogs.write'), controller.updateVisibility);
  router.post('/:id/copy', authorize('catalogs.write'), controller.copyTemplate);
  router.get('/:id', authorize('catalogs.read'), controller.getTemplate);
  router.put('/:id', authorize('catalogs.write'), controller.updateTemplate);
  router.delete('/:id', authorize('catalogs.write'), controller.deleteTemplate);

  return router;
}

function createRecordFormsHandlers({ pool }) {
  const controller = createFormsController(createFormsService(pool));
  return {
    classifyQuestions: controller.classifyQuestions,
    classify: controller.classify,
    confirmClassification: controller.confirmClassification,
    listClassifications: controller.listClassifications,
    getAnswers: controller.getAnswers,
    putAnswers: controller.putAnswers,
    submitForm: controller.submitForm,
  };
}

module.exports = { createFormsRouter, createRecordFormsHandlers };
