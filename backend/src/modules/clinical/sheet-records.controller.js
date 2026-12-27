// HTTP layer for the slide-5 adapter: request in, service call, Sheet-shaped envelope out.
const { fullShape, listShape, historyShape, summaryShape, statusShape } = require('./sheet-records.mapper');

const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });
const PUT_RULES = { fields: ['status', 'instructions', 'reason'], statuses: ['completed', 'cancelled'] };
const PATCH_RULES = { fields: ['status', 'reason'], statuses: ['cancelled'] };

function createSheetRecordControllers(service) {
  return {
    async searchPatients(req, res) { ok(res, await service.searchPatients(req.auth, req.query)); },
    async createPatient(req, res) { ok(res, await service.createPatient(req.auth, req.body), 201); },
    async createRecord(req, res) {
      const created = await service.createRecord(req.auth, req.body);
      ok(res, {
        ...fullShape(created.row),
        ...(created.visit_id ? { visit_id: created.visit_id } : {}),
        ...(created.form_id ? { form_id: created.form_id } : {}),
      }, 201);
    },
    async listRecords(req, res) { ok(res, (await service.listRecords(req.auth, req.query)).map(listShape)); },
    async history(req, res) { ok(res, (await service.historyOf(req.auth, req.params.id)).map(historyShape)); },
    async getRecord(req, res) { ok(res, fullShape(await service.getRecord(req.auth, req.params.id))); },
    async summary(req, res) { ok(res, summaryShape(await service.getRecord(req.auth, req.params.id))); },
    async accept(req, res) { ok(res, await service.accept(req.auth, req.params.id)); },
    async finalize(req, res) { ok(res, fullShape(await service.close(req.auth, req.params.id, req.body, PUT_RULES))); },
    async cancel(req, res) { ok(res, statusShape(await service.close(req.auth, req.params.id, req.body, PATCH_RULES))); },
    async remove(req, res) { ok(res, await service.remove(req.auth, req.params.id, req.body)); },
  };
}

module.exports = { createSheetRecordControllers };
