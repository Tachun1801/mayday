const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { createConsultationTxRepositories } = require('./consultation.repository');

function createConsultationUow(pool, { createRepositories = createConsultationTxRepositories } = {}) {
  return {
    async run(work) {
      if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
      try {
        return await withTransaction(pool, async (client) => {
          const repos = createRepositories(client);
          return work(repos);
        });
      } catch (error) {
        if (error.code === '42501') {
          throw new HttpError(403, '3103', 'Doctor permission required for this template');
        }
        if (['23505', '40001', '40P01'].includes(error.code)) {
          throw new HttpError(409, '2003', 'Conflicting clinical consultation data');
        }
        if (['23503', '23514', '23502', '22001', '22003', '22007', '22008', '22P02', '22015'].includes(error.code)) {
          throw new HttpError(400, '2003', 'Invalid consultation request');
        }
        throw error;
      }
    },
  };
}

module.exports = { createConsultationUow };
