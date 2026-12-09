// HTTP layer for the slide-6 adapter. POST answers 201 with the Sheet's 1000 code and a one-element array (the Sheet types data as array).
const { scoreShape } = require('./sheet-uas.mapper');

const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createSheetUasController(service) {
  return {
    async eligibility(req, res) { ok(res, await service.eligibility(req.auth)); },
    async create(req, res) { ok(res, [scoreShape(await service.create(req.auth, req.body))], 201); },
    async history(req, res) { ok(res, (await service.historyOf(req.auth, req.params.patient_id)).map(scoreShape)); },
  };
}

module.exports = { createSheetUasController };
