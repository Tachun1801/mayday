// HTTP layer for the slide-4 adapter. `kind` is branches | departments | rooms.
const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createFacilityController(service, kind) {
  return {
    async list(req, res) { ok(res, await service.list(kind, req.query)); },
    async get(req, res) { ok(res, await service.get(kind, req.params.id)); },
    async create(req, res) { ok(res, await service.create(kind, req.body), 201); },
    async update(req, res) { ok(res, await service.update(kind, req.params.id, req.body)); },
    async remove(req, res) { ok(res, await service.remove(kind, req.params.id)); },
  };
}

module.exports = { createFacilityController };
