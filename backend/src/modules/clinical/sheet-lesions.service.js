const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const repository = require('./sheet-lesions.repository');
const validate = require('./sheet-lesions.validation');

const fail = (status, code, message) => new HttpError(status, code, message);
const NOT_FOUND = { episode: () => fail(404, '7001', 'Lesion episode not found'), location: () => fail(404, '7002', 'Lesion location not found'), photo: () => fail(404, '7003', 'Lesion photo record not found') };

function createSheetLesionService(pool) {
  const db = () => { if (!pool) throw fail(503, '9902', 'Database connection unavailable'); return pool; };
  // The caller must be the owning patient (checked first so dual-identity staff/patients can access their own record)
  // or a doctor with a visit on the guarding record (3105 for unassigned staff, 3106 for foreign patient).
  async function access(auth, context) {
    if (!auth?.staff_id && !auth?.patient_id) throw fail(403, '3101', 'Permission denied');
    if (auth.patient_id && String(auth.patient_id) === context.patient_id) return;
    if (auth.staff_id) {
      if (context.record_id && await repository.staffHasVisit(db(), context.record_id, String(auth.staff_id))) return;
      throw fail(403, '3105', 'Doctor not assigned to this record');
    }
    throw fail(403, '3106', "Cannot access another user's data");
  }
  async function guarded(auth, loader, kind, id) {
    const context = await loader(db(), id);
    if (!context) throw NOT_FOUND[kind]();
    await access(auth, context);
    return context;
  }
  // Writes lock the guarding record and require it to be writable (completed -> 4003, cancelled -> 4009). Episodes without a record (ma_ho_so_man NULL) are read-only: nothing guards their state, so writes are refused.
  async function mutate(context, work, deleting = false) {
    try {
      return await withTransaction(db(), async (client) => {
        if (!context.record_id) throw fail(409, '4002', 'Active medical record required');
        const record = await repository.lockRecord(client, context.record_id);
        if (!record) throw fail(404, '4001', 'Medical record not found');
        if (!['draft', 'in_progress'].includes(record.status)) throw fail(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
        return work(client);
      });
    } catch (error) {
      if (['23503', '23001'].includes(error.code)) throw deleting ? fail(409, '2003', 'Resource is still referenced by other data') : fail(400, '2003', 'Invalid parameter value');
      if (['23514', '23502', '22001', '22003', '22P02'].includes(error.code)) throw fail(400, '2003', 'Invalid parameter value');
      throw error;
    }
  }
  const updateOf = (kind, read) => (client, id, values) => repository.update(client, kind, id, values).then(async (count) => {
    if (!count) throw NOT_FOUND[kind]();
    return read(client, id);
  });

  return {
    episodes: {
      async create(auth, body) {
        const input = validate.createEpisode(body);
        const record = await repository.recordForCreate(db(), input.recordId);
        if (!record) throw fail(404, '4001', 'Medical record not found');
        const context = { patient_id: record.patient_id, record_id: record.id };
        await access(auth, context);
        if (record.kind !== 'MAN') throw fail(400, '2003', 'Chronic medical record required');
        return mutate(context, async (client) => {
          const created = await repository.insert(client, 'episode', { ma_benh_nhan: record.patient_id, ma_ho_so_man: record.id }, input.values);
          return repository.readEpisode(client, created.id);
        });
      },
      // lesion01: the patient's episodes. The DB has no creator column, so "created by the patient" means episodes of that patient.
      async listMine(auth, query) {
        if (!auth?.patient_id) throw fail(403, '3104', 'Patient role required');
        const recordId = query.medical_record_id === undefined ? null : validate.identifier(query.medical_record_id);
        if (!await repository.activeChronicRecord(db(), String(auth.patient_id))) throw fail(409, '4002', 'Active medical record required');
        return repository.listEpisodesOfPatient(db(), String(auth.patient_id), recordId);
      },
      // Sheet `GET /api/lesion-episodes/record/:medical_record_id`: episodes linked to a specific medical record.
      async listByRecord(auth, rawRecordId) {
        const recordId = validate.identifier(rawRecordId);
        const record = await repository.recordForCreate(db(), recordId);
        if (!record) throw fail(404, '4001', 'Medical record not found');
        await access(auth, { patient_id: record.patient_id, record_id: record.id });
        return repository.listEpisodesOfRecord(db(), recordId);
      },
      async get(auth, rawId) {
        const id = validate.identifier(rawId);
        await guarded(auth, repository.episodeContext, 'episode', id);
        return repository.readEpisode(db(), id);
      },
      async update(auth, rawId, body) {
        const id = validate.identifier(rawId), values = validate.patchEpisode(body);
        const context = await guarded(auth, repository.episodeContext, 'episode', id);
        return mutate(context, (client) => updateOf('episode', repository.readEpisode)(client, id, values));
      },
      async remove(auth, rawId) {
        const id = validate.identifier(rawId);
        const context = await guarded(auth, repository.episodeContext, 'episode', id);
        await mutate(context, async (client) => { if (!await repository.remove(client, 'episode', id)) throw NOT_FOUND.episode(); }, true);
        return {};
      },
    },
    locations: {
      async create(auth, body) {
        const input = validate.createLocation(body);
        const context = await guarded(auth, repository.episodeContext, 'episode', input.episodeId);
        return mutate(context, async (client) => {
          const created = await repository.insert(client, 'location', { ma_dot_ton_thuong_da: input.episodeId }, input.values);
          return repository.readLocation(client, created.id);
        });
      },
      async listByEpisode(auth, rawEpisodeId) {
        const episodeId = validate.identifier(rawEpisodeId);
        await guarded(auth, repository.episodeContext, 'episode', episodeId);
        return repository.listLocationsOfEpisode(db(), episodeId);
      },
      async update(auth, rawId, body) {
        const id = validate.identifier(rawId), values = validate.patchLocation(body);
        const context = await guarded(auth, repository.locationContext, 'location', id);
        return mutate(context, (client) => updateOf('location', repository.readLocation)(client, id, values));
      },
      async remove(auth, rawId) {
        const id = validate.identifier(rawId);
        const context = await guarded(auth, repository.locationContext, 'location', id);
        await mutate(context, async (client) => { if (!await repository.remove(client, 'location', id)) throw NOT_FOUND.location(); }, true);
        return {};
      },
    },
    photos: {
      async create(auth, body) {
        const input = validate.createPhoto(body);
        const context = await guarded(auth, repository.episodeContext, 'episode', input.episodeId);
        return mutate(context, async (client) => {
          const locationId = input.values.ma_vi_tri_ton_thuong;
          if (locationId && !await repository.locationInEpisode(client, input.episodeId, locationId)) throw NOT_FOUND.location();
          if (!context.record_id || !await repository.attachmentInRecord(client, context.record_id, input.values.ma_tep_dinh_kem)) throw fail(404, '6005', 'Image attachment not found');
          const created = await repository.insert(client, 'photo', { ma_dot_ton_thuong_da: input.episodeId }, input.values);
          return repository.readPhoto(client, created.id);
        });
      },
      async listByLocation(auth, rawLocationId) {
        const locationId = validate.identifier(rawLocationId);
        await guarded(auth, repository.locationContext, 'location', locationId);
        return repository.listPhotosOfLocation(db(), locationId);
      },
      async update(auth, rawId, body) {
        const id = validate.identifier(rawId), values = validate.patchPhoto(body);
        const context = await guarded(auth, repository.photoContext, 'photo', id);
        return mutate(context, (client) => updateOf('photo', repository.readPhoto)(client, id, values));
      },
      async remove(auth, rawId) {
        const id = validate.identifier(rawId);
        const context = await guarded(auth, repository.photoContext, 'photo', id);
        await mutate(context, async (client) => { if (!await repository.remove(client, 'photo', id)) throw NOT_FOUND.photo(); }, true);
        return {};
      },
    },
  };
}

module.exports = { createSheetLesionService };
