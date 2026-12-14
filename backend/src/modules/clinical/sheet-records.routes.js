// Slide 5 (patients + medical records) adapter routes. Layers: controller -> service -> repository (see README).
// POST /medical_records is not built (template_id has nowhere to be stored). See doc/slide-gaps.md and doc/current-api.md.
const { Router } = require('express');
const { HttpError } = require('../../shared/errors');
const { createSheetRecordService } = require('./sheet-records.service');
const { createSheetRecordControllers } = require('./sheet-records.controller');
const { createRecordFormsHandlers } = require('../forms/forms.routes');

const denied = () => new HttpError(403, '3101', 'Permission denied');

function createSheetRecordRouters({ pool, authenticate, authorize, patientSignupRoleId }) {
  const controller = createSheetRecordControllers(createSheetRecordService({ pool, patientSignupRoleId }));
  const recordForms = createRecordFormsHandlers({ pool });
  const staffOnly = (req, _res, next) => (req.auth?.staff_id ? next() : next(denied()));
  const anyone = (req, _res, next) => (req.auth?.staff_id || req.auth?.patient_id ? next() : next(denied()));

  // ---- docpat01 / docpat02 ----
  const patients = Router();
  patients.use(authenticate, staffOnly);
  patients.get('/search', authorize('patients.read'), controller.searchPatients);
  patients.post('/', authorize('patients.write'), controller.createPatient);
  patients.post('/create', authorize('patients.write'), controller.createPatient);

  // ---- medrec* ----
  const records = Router();
  records.use(authenticate);
  records.get('/classify-questions', anyone, authorize('records.read'), recordForms.classifyQuestions);
  records.get('/all', staffOnly, authorize('records.read'), controller.listRecords);
  records.get('/patients/:id/history', anyone, authorize('records.read'), controller.history);
  records.get('/:id/answers', anyone, authorize('records.read'), recordForms.getAnswers);
  records.put('/:id/answers', anyone, authorize('records.write'), recordForms.putAnswers);
  records.get('/:id', anyone, authorize('records.read'), controller.getRecord);
  records.get('/:id/summary', anyone, authorize('records.read'), controller.summary);
  records.post('/:id/accept', staffOnly, authorize('records.write'), controller.accept);
  records.put('/:id', staffOnly, authorize('records.write'), controller.finalize);
  records.patch('/:id/status', anyone, authorize('records.write'), controller.cancel);
  records.delete('/:id', staffOnly, authorize('accounts.write'), controller.remove);
  return { patients, records };
}

module.exports = { createSheetRecordRouters };
