const { Router } = require('express');
const { createNotificationsService } = require('./notifications.service');
const { createNotificationsController } = require('./notifications.controller');

function createNotificationsRouter({ pool, authenticate }) {
  const controller = createNotificationsController(createNotificationsService(pool));
  const router = Router();
  router.use(authenticate);
  router.post('/register_token', controller.registerToken);
  router.post('/', controller.registerToken);
  router.get('/devices', controller.listDevices);
  router.delete('/devices/:deviceId', controller.deactivateDevice);
  router.get('/', controller.list);
  router.put('/read-all', controller.markAllRead);
  router.put('/:id/read', controller.markRead);
  router.put('/:id', controller.markRead);
  router.delete('/:id', controller.remove);
  return router;
}

module.exports = { createNotificationsRouter };
