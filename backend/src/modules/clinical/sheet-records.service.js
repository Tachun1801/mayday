const bcrypt = require('bcryptjs');
const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { BCRYPT_COST } = require('../../shared/password-policy');
const { validateSignup } = require('../auth/signup.validation');
const { validatePatch, present } = require('../auth/profile.service');
const { createProfileRepository } = require('../auth/profile.repository');
const { signupRole, insertPatientAccount } = require('../auth/signup.repository');
const { identifier, pagination, keyword } = require('./clinical.validation');
const repository = require('./sheet-records.repository');
const { invalid, object, patientSearchFilters, listStatus, closeInput, removeInput } = require('./sheet-records.validation');
const { genderOut } = require('./sheet-records.mapper');

const fail = (status, code, message) => new HttpError(status, code, message);
const notFound = () => fail(404, '4001', 'Medical record not found');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const PATIENT_FIELDS = ['full_name', 'phone', 'password', 'confirm_password', 'gender', 'year_of_birth', 'work_place', 'career', 'ethnic', 'hamlet_address',
  'commune_address', 'city_address', 'health_insurance_number', 'health_insurance_validate', 'next_of_kin_name', 'next_of_kin_phone'];

function createSheetRecordService({ pool, patientSignupRoleId }) {
  const profiles = createProfileRepository(pool);
  const db = () => { if (!pool) throw fail(503, '9902', 'Database connection unavailable'); return pool; };
  // Record writes: constraint violations become 4xx. (Patient creation maps its own errors, see createPatient.)
  async function tx(work) {
    try { return await withTransaction(db(), work); } catch (error) {
      if (['23503', '23001'].includes(error.code)) throw invalid();
      if (error.code === 'P0001') {
        if (/đã hủy|hoàn thành|cancelled|completed/i.test(error.message || '')) {
          throw fail(409, '4009', 'Invalid medical record status');
        }
        throw invalid();
      }
      if (['23514', '23502', '22001', '22P02', '22P05'].includes(error.code)) throw invalid();
      if (['40001', '40P01', '23505'].includes(error.code)) throw fail(409, '2003', 'Conflicting medical record data');
      throw error;
    }
  }
  function assertViewable(auth, patientId) {
    if (auth.staff_id) return;
    if (String(auth.patient_id) !== String(patientId)) throw fail(403, '3106', "Cannot access another user's data");
  }

  return {
    // ---- docpat01 / docpat02 ----
    async searchPatients(query) {
      const paging = pagination(query), word = keyword(query.keyword);
      const rows = await repository.searchPatients(db(), { word, ...patientSearchFilters(query), limit: paging.limit, offset: paging.offset });
      return rows.map((row) => ({ ...row, gender: genderOut(row.gender) }));
    },
    async createPatient(body) {
      if (!patientSignupRoleId) throw fail(503, '9902', 'Patient role is not configured');
      object(body, PATIENT_FIELDS);
      const account = {}, extra = {};
      for (const [key, value] of Object.entries(body)) (['full_name', 'phone', 'password', 'confirm_password', 'gender'].includes(key) ? account : extra)[key] = value;
      const input = validateSignup(account), changes = Object.keys(extra).length ? validatePatch(extra) : {};
      const hash = await bcrypt.hash(input.password, BCRYPT_COST);
      const result = await withTransaction(db(), async (client) => {
        if (!await signupRole(client, patientSignupRoleId)) throw new Error('Patient registration role unavailable');
        const created = await insertPatientAccount(client, patientSignupRoleId, input, hash);
        await profiles.write(client, created.patient_id, changes);
        return created;
      }).catch((error) => {
        if (error.code === '23505') throw fail(409, '3006', 'User phone or email already exists');
        if (['23503', '23514', '23502', '22001'].includes(error.code)) throw invalid();
        throw error;
      });
      const row = await profiles.read(result.patient_id);
      return { ...present({ account_id: result.account_id, role_id: String(patientSignupRoleId), patient_id: result.patient_id }, row), patient_id: result.patient_id };
    },

    // ---- medrec* reads ----
    async listRecords(query) {
      const paging = pagination(query), status = listStatus(query.status);
      const patientId = query.patient_id !== undefined ? identifier(query.patient_id) : undefined;
      return repository.listRecords(db(), { status, patientId, limit: paging.limit, offset: paging.offset });
    },
    async historyOf(auth, rawPatientId) {
      const patientId = identifier(rawPatientId);
      assertViewable(auth, patientId);
      return repository.recordsOfPatient(db(), patientId);
    },
    async getRecord(auth, rawId) {
      const row = await repository.readRecord(db(), identifier(rawId));
      if (!row) throw notFound();
      assertViewable(auth, row.patient_id);
      return row;
    },

    // ---- medrec* writes ----
    async accept(auth, rawId) {
      const id = identifier(rawId), staffId = String(auth.staff_id);
      return tx(async (client) => {
        const record = await repository.lockRecord(client, id);
        if (!record) throw notFound();
        if (['completed', 'cancelled'].includes(record.status) || (record.status === 'pending' && !record.has_visit)) throw fail(409, '4004', 'Medical record not in pending status');
        if (record.status !== 'draft' || record.has_visit) throw fail(409, '4005', 'Medical record already accepted by another doctor');
        await repository.createFirstVisit(client, { recordId: id, staffId, kind: record.kind, date: today() });
        return { medical_record_id: id, assigned_doctor_id: staffId, status: 'in_progress' };
      });
    },
    // `rules` = { fields, statuses } of the calling route (PUT: completed|cancelled with instructions/reason; PATCH: cancelled only).
    async close(auth, rawId, body, rules) {
      const id = identifier(rawId), staffId = auth.staff_id ? String(auth.staff_id) : null;
      const patientId = auth.patient_id ? String(auth.patient_id) : null;
      const actorPersonId = String(auth.person_id || auth.staff_id || auth.patient_id);
      const { status, instructions, reason } = closeInput(body, rules);
      return tx(async (client) => {
        const record = await repository.lockRecord(client, id);
        if (!record) throw notFound();
        const mine = staffId ? await repository.isAssigned(client, id, staffId) : false;
        const isOwner = Boolean(patientId && patientId === record.patient_id);
        const allowOwnerCancel = status === 'cancelled' && instructions === undefined && isOwner;
        if (!staffId && !isOwner) throw fail(403, '3106', "Cannot access another user's data");
        if (staffId && !mine && !allowOwnerCancel) throw fail(403, '3105', 'Doctor not assigned to this record');
        if (record.status === 'completed') throw fail(409, '4003', 'Medical record already completed');
        if (record.status === 'cancelled') throw fail(409, '4009', 'Invalid medical record status');
        if (!mine && isOwner && (record.status !== 'draft' || record.has_visit)) throw fail(403, '3101', 'Permission denied');
        if (status === 'cancelled') {
          const cancelled = await repository.cancelRecord(client, id, actorPersonId, reason);
          if (!cancelled) throw fail(409, '4009', 'Invalid medical record status');
        } else await repository.setRecordStatus(client, id, status);
        if (typeof instructions === 'string') await repository.setLatestInstructions(client, id, staffId, instructions);
        return repository.readRecord(client, id);
      });
    },
    async remove(auth, rawId, body) {
      const id = identifier(rawId);
      const actorPersonId = String(auth.person_id || auth.staff_id);
      const { reason } = removeInput(body);
      await tx(async (client) => {
        const record = await repository.lockRecord(client, id);
        if (!record) throw notFound();
        if (record.status === 'cancelled') throw fail(409, '4009', 'Medical record already cancelled');
        const cancelled = await repository.cancelRecord(client, id, actorPersonId, reason);
        if (!cancelled) throw fail(409, '4009', 'Medical record already cancelled');
      });
      return {};
    },
  };
}

module.exports = { createSheetRecordService };
