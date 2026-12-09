// HTTP layer for the slide-7 adapter. 201 with the Sheet's detailed code 1000 (the Sheet's 1001 is not in its response-code table).
const { prescriptionShape } = require('./sheet-prescriptions.mapper');

function createSheetPrescriptionController(service) {
  return {
    async create(req, res) { res.status(201).json({ code: '1000', message: 'OK', data: prescriptionShape(await service.create(req.auth, req.body)) }); },
  };
}

module.exports = { createSheetPrescriptionController };
