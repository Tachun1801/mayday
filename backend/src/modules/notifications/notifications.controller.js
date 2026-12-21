const { toSheetNotification } = require('./notifications.mapper');
const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createNotificationsController(service) {
  return {
    async registerToken(req, res) { ok(res, await service.registerToken(req.auth, req.sessionId, req.body), 201); },
    // `data` is the array the Sheet asks for; paging and the unread counter travel next to it in `meta`.
    async list(req, res) {
      const { items, ...meta } = await service.list(req.auth, req.query);
      res.json({ code: '1000', message: 'OK', data: items.map(toSheetNotification), meta });
    },
    async markAllRead(req, res) { ok(res, await service.markAllRead(req.auth, req.body)); },
    async markRead(req, res) { ok(res, await service.markRead(req.auth, req.params.id)); },
    async remove(req, res) { ok(res, await service.remove(req.auth, req.params.id)); },
    async listDevices(req, res) { ok(res, await service.listDevices(req.auth)); },
    async deactivateDevice(req, res) { ok(res, await service.deactivateDevice(req.auth, req.params.deviceId)); },
  };
}

module.exports = { createNotificationsController };
