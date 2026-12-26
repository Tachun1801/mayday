const express = require('express');
const { healthRouter } = require('../modules/health/health.routes');
const { notFound, errorHandler, createErrorHandler } = require('../shared/http');
const { createRequestLogMiddleware } = require('../shared/request-log');
const { corsMiddleware } = require('./cors');
const { createWritePolicy } = require('./write-policy');

function createApp({ pool = null, authConfig = {}, mediaStorage = null, smsSender = null, aiConfig = null, databaseWriteEnabled = false, corsOrigins = [], trustProxyHops = 0, nodeEnv = 'development', webSessionCookieSecure = 'auto', refreshReuseGraceSeconds = 0, logger, createRequestId } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops);
  app.use(createRequestLogMiddleware({ createId: createRequestId }));
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(corsMiddleware(corsOrigins));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1', createWritePolicy({ enabled: databaseWriteEnabled }));
  app.use('/health', healthRouter);
  if (pool && authConfig.jwtSecret) {
    const { createAuthModule } = require('../modules/auth/auth');
    const { createClinicalRouter } = require('../modules/clinical/clinical.routes');
    const { createAdministrationRouter } = require('../modules/administration/administration.routes');
    const { createMediaRouter } = require('../modules/media/media.routes');
    const auth = createAuthModule({ pool, ...authConfig, smsSender, nodeEnv, webSessionCookieSecure, refreshReuseGraceSeconds });
    const { createCapacity } = require('../modules/media/capacity');
    const capacity = createCapacity();
    const { createAvatarService } = require('../modules/auth/avatar.service');
    const { createAvatarRouters } = require('../modules/auth/avatar.routes');
    const avatarRouters = createAvatarRouters({
      service: createAvatarService({ pool, storage: mediaStorage, actionPermissions: authConfig.actionPermissions }),
      authenticate: auth.authenticate,
      capacity,
    });
    app.use('/api/v1/auth', auth.router);
    app.use('/api/v1/profile/avatar', avatarRouters.profileAvatar);
    app.use('/api/v1/profile', auth.profileRouter);
    app.use('/api/v1/users', avatarRouters.userAvatar);
    const dependencies = { capacity, pool, mediaStorage, aiConfig, actionPermissions: authConfig.actionPermissions, patientSignupRoleId: authConfig.patientSignupRoleId, authenticate: auth.authenticate, authorize: auth.authorize };
    const { createWorkstationNavRouter } = require('../modules/clinical/workstation-nav.routes');
    const { createSheetAdminRouters } = require('../modules/administration/sheet-admin.routes');
    const sheetAdmin = createSheetAdminRouters({ ...dependencies, actionPermissions: authConfig.actionPermissions });
    // Slide 2 create-staff alias (auth.router does not match /admin/create-staff); Slide 3 routes precede the legacy /admin router.
    app.use('/api/v1/auth/admin/create-staff', sheetAdmin.createStaff);
    app.use('/api/v1/admin/users', sheetAdmin.users);
    app.use('/api/v1/roles', sheetAdmin.roles);
    app.use('/api/v1/permissions', sheetAdmin.permissions);
    app.use('/api/v1/role_permissions', sheetAdmin.rolePermissions);
    const { createFacilityAdminRouters } = require('../modules/administration/facility-admin.routes');
    const facilityAdmin = createFacilityAdminRouters(dependencies);
    app.use('/api/v1/branches', facilityAdmin.branches);
    app.use('/api/v1/departments', facilityAdmin.departments);
    app.use('/api/v1/rooms', facilityAdmin.rooms);
    const { createSheetRecordRouters } = require('../modules/clinical/sheet-records.routes');
    const sheetRecords = createSheetRecordRouters(dependencies);
    app.use('/api/v1/doctor/patients', sheetRecords.patients);
    app.use('/api/v1/medical_records', sheetRecords.records);
    const { createSheetUasRouter } = require('../modules/clinical/sheet-uas.routes');
    app.use('/api/v1/uas7-scores', createSheetUasRouter(dependencies));
    const { createSheetPrescriptionRouter } = require('../modules/clinical/sheet-prescriptions.routes');
    app.use('/api/v1/prescriptions', createSheetPrescriptionRouter(dependencies));
    const { createSheetLabRouters } = require('../modules/clinical/sheet-labs.routes');
    const sheetLabs = createSheetLabRouters(dependencies);
    app.use('/api/v1/lab-requests', sheetLabs.requests);
    app.use('/api/v1/lab-results', sheetLabs.results);
    const { createSheetMediaRouter } = require('../modules/media/sheet-media.routes');
    app.use('/api/v1/image-attachments', createSheetMediaRouter(dependencies));
    const { createSheetLesionRouters } = require('../modules/clinical/sheet-lesions.routes');
    const sheetLesions = createSheetLesionRouters(dependencies);
    app.use('/api/v1/lesion-episodes', sheetLesions.episodes);
    app.use('/api/v1/lesion-locations', sheetLesions.locations);
    app.use('/api/v1/lesion-photos', sheetLesions.photos);
    const { createNotificationsRouter } = require('../modules/notifications/notifications.routes');
    app.use('/api/v1/notifications', createNotificationsRouter(dependencies));
    const { createFormsRouter } = require('../modules/forms/forms.routes');
    app.use('/api/v1/templates', createFormsRouter(dependencies));
    const { createAiPredictRouter } = require('../modules/integrations/ai-predict.routes');
    app.use('/api/v1/ai', createAiPredictRouter({ aiConfig, authenticate: auth.authenticate, authorize: auth.authorize, capacity }));
    const { createOpenApiRouter } = require('../modules/health/openapi.routes');
    app.use('/api/v1', createOpenApiRouter({ authenticate: auth.authenticate }));
    const { createAnalyticsRouter } = require('../modules/clinical/analytics.routes');
    app.use('/api/v1', createAnalyticsRouter(dependencies));
    app.use('/api/v1/admin', createAdministrationRouter({ ...dependencies, actionPermissions: authConfig.actionPermissions }));
    app.use('/api/v1/medical-records/:id/attachments', createMediaRouter(dependencies));
    app.use('/api/v1', createWorkstationNavRouter(dependencies));
    app.use('/api/v1', createClinicalRouter(dependencies));
  }
  app.use(notFound);
  app.use(logger === undefined ? errorHandler : createErrorHandler({ logger }));
  return app;
}

module.exports = { createApp };
