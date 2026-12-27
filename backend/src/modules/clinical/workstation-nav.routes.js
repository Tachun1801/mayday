const { Router } = require('express');
const { HttpError } = require('../../shared/errors');
const { createWorkstationNavService } = require('./workstation-nav.service');
const { createWorkspaceSnapshotService } = require('./workspace-snapshot.service');
const { createWorkspaceWriteService } = require('./workspace-write.service');
const { createPatientDashboardService } = require('./patient-dashboard.service');

const staffOnly = (req, _res, next) => (req.auth?.staff_id ? next() : next(new HttpError(403, '3101', 'Permission denied')));

function createWorkstationNavRouter({ pool, authenticate, authorize, actionPermissions }) {
  const router = Router();
  const navService = createWorkstationNavService({ pool, actionPermissions });
  const snapshotService = createWorkspaceSnapshotService({ pool, actionPermissions });
  const writeService = createWorkspaceWriteService({ pool, actionPermissions });
  const patientDashboardService = createPatientDashboardService({ pool });

  router.get('/patient-portal/dashboard', authenticate, authorize('records.read'), async (req, res, next) => {
    try {
      const data = await patientDashboardService.readDashboard(req.auth);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  router.get('/medical-records/:id/workspace', authenticate, staffOnly, authorize('records.read'), async (req, res, next) => {
    try {
      const data = await snapshotService.readWorkspace(req.auth, req.params.id);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/medical-records/:id/workspace', authenticate, authorize('records.write'), async (req, res, next) => {
    try {
      const data = await writeService.saveWorkspace(req.auth, req.params.id, req.body);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  router.post('/medical-records/:id/remind-diary', authenticate, authorize('records.write'), async (req, res, next) => {
    try {
      const data = await writeService.remindDiary(req.auth, req.params.id, req.body);
      res.status(201).json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  router.get('/doctor/worklist', authenticate, authorize('records.read'), async (req, res, next) => {
    try {
      const data = await navService.worklist(req.auth, req.query);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  router.get('/workspace/counters', authenticate, async (req, res, next) => {
    try {
      const data = await navService.counters(req.auth);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  router.get('/workspace/search', authenticate, async (req, res, next) => {
    try {
      const data = await navService.search(req.auth, req.query);
      res.json({ code: '1000', message: 'OK', data });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createWorkstationNavRouter };
