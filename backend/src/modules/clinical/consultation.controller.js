const { HttpError } = require('../../shared/errors');
const { createConsultationReadsRepository } = require('./consultation.repository');
const { createConsultationUow } = require('./consultation.uow');
const { createConsultationService } = require('./consultation.service');

function createConsultationController(poolOrPorts) {
  const isPorts = Boolean(poolOrPorts && typeof poolOrPorts === 'object' && ('reads' in poolOrPorts || 'uow' in poolOrPorts));
  const reads = isPorts
    ? poolOrPorts.reads
    : poolOrPorts
      ? createConsultationReadsRepository(poolOrPorts)
      : {
          async listQueue() {
            throw new HttpError(503, '9902', 'Database connection unavailable');
          },
        };
  const uow = isPorts ? poolOrPorts.uow : createConsultationUow(poolOrPorts);
  const service = createConsultationService({ reads, uow });

  return {
    create: async (req, res) => {
      const data = await service.create(req.auth, req.body);
      res.status(201).json({ code: '1000', message: 'OK', data });
    },
    patch: async (req, res) => {
      const data = await service.patch(req.auth, req.params.id, req.body);
      res.json({ code: '1000', message: 'OK', data });
    },
    queue: async (req, res) => {
      const data = await service.queue(req.auth, req.query);
      res.json({ code: '1000', message: 'OK', data });
    },
    accept: async (req, res) => {
      const data = await service.accept(req.auth, req.params.id, req.body);
      res.status(201).json({ code: '1000', message: 'OK', data });
    },
  };
}

module.exports = { createConsultationController };
