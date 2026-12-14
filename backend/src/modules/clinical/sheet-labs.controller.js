const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createSheetLabControllers(service) {
  return {
    async listCatalog(req, res) { ok(res, await service.listCatalog(req.query)); },
    async create(req, res) { ok(res, await service.create(req.auth, req.body), 201); },
    async getResults(req, res) { ok(res, await service.getResultsForRecord(req.auth, req.params.record_id)); },
    async cancelRequest(req, res) { ok(res, await service.cancelRequest(req.auth, req.params.id, req.body)); },
    async cancelItem(req, res) { ok(res, await service.cancelItem(req.auth, req.params.id, req.params.code)); },
    async linkResult(req, res) { ok(res, await service.linkResult(req.auth, req.params.id, req.body)); },
  };
}

module.exports = { createSheetLabControllers };
