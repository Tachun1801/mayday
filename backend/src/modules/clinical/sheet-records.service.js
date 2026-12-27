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
const { invalid, object, patientSearchFilters, listStatus, closeInput, removeInput, createRecordInput } = require('./sheet-records.validation');
const { genderOut } = require('./sheet-records.mapper');
const { createFormsRepository, setActorContext } = require('../forms/forms.repository');
const { publishPatientNotificationSafely } = require('../notifications/notifications.publisher');
const { assertTreatingDoctorRole, assertPatientManagerRole, isNurse } = require('./record-access');

const fail = (status, code, message) => new HttpError(status, code, message);
const notFound = () => fail(404, '4001', 'Medical record not found');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const PATIENT_FIELDS = ['full_name', 'phone', 'password', 'confirm_password', 'gender', 'year_of_birth', 'work_place', 'career', 'ethnic', 'hamlet_address',
  'commune_address', 'city_address', 'health_insurance_number', 'health_insurance_validate', 'next_of_kin_name', 'next_of_kin_phone'];

function createSheetRecordService({ pool, patientSignupRoleId }) {
  const profiles = createProfileRepository(pool);
  const formsRepo = createFormsRepository(pool);
  const db = () => { if (!pool) throw fail(503, '9902', 'Database connection unavailable'); return pool; };
  // Record writes: constraint violations become 4xx. (Patient creation maps its own errors, see createPatient.)
  async function tx(work) {
    try { return await withTransaction(db(), work); } catch (error) {
      if (error.code === '42501') throw fail(403, '3103', 'Doctor permission required for this template');
      if (['23503', '23001'].includes(error.code)) throw invalid();
      if (error.code === 'P0001') {
        const msg = error.message || '';
        if (/Câu hỏi .* không thuộc mẫu/i.test(msg)) throw fail(404, '4008', 'Unknown question code');
        if (/đã hủy|hoàn thành|cancelled|completed|đã được bác sĩ chốt/i.test(msg)) {
          throw fail(409, '4009', 'Invalid medical record status');
        }
        throw invalid();
      }
      if (['23514', '23502', '22001', '22P02', '22P05'].includes(error.code)) throw invalid();
      if (['40001', '40P01', '23505'].includes(error.code)) throw fail(409, '2003', 'Conflicting medical record data');
      throw error;
    }
  }
  async function assertRecordReadable(auth, row) {
    if (auth?.patient_id && String(auth.patient_id) === String(row.patient_id)) return;
    if (auth?.staff_id) {
      const staffId = String(auth.staff_id);
      if (!await repository.isAssigned(db(), row.medical_record_id, staffId)
        && !(isNurse(auth) && await repository.isInBranchOfRecord(db(), row.medical_record_id, staffId))) {
        throw fail(403, '3105', 'Doctor not assigned to this record');
      }
      return;
    }
    throw fail(403, '3106', "Cannot access another user's data");
  }

  return {
    // ---- docpat01 / docpat02 ----
    async searchPatients(auth, query) {
      if (!auth?.staff_id) throw fail(403, '3101', 'Permission denied');
      const paging = pagination(query), word = keyword(query.keyword);
      const rows = await repository.searchPatients(db(), {
        word, ...patientSearchFilters(query), limit: paging.limit, offset: paging.offset, staffId: String(auth.staff_id), nurse: isNurse(auth),
      });
      return rows.map((row) => ({ ...row, gender: genderOut(row.gender) }));
    },
    async createPatient(auth, body) {
      assertPatientManagerRole(auth);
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
    async listRecords(auth, query) {
      if (!auth?.staff_id) throw fail(403, '3101', 'Permission denied');
      const paging = pagination(query), status = listStatus(query.status);
      const patientId = query.patient_id !== undefined ? identifier(query.patient_id) : undefined;
      return repository.listRecords(db(), { status, patientId, limit: paging.limit, offset: paging.offset, staffId: String(auth.staff_id), nurse: isNurse(auth) });
    },
    async historyOf(auth, rawPatientId) {
      const patientId = identifier(rawPatientId);
      if (auth?.patient_id && String(auth.patient_id) === patientId) {
        return repository.recordsOfPatient(db(), patientId, null);
      }
      if (auth?.staff_id) {
        const staffId = String(auth.staff_id);
        const nurse = isNurse(auth);
        if (!await repository.isAssignedToPatient(db(), patientId, staffId)
          && !(nurse && await repository.isInBranchOfPatient(db(), patientId, staffId))) {
          throw fail(403, '3105', 'Doctor not assigned to this record');
        }
        return repository.recordsOfPatient(db(), patientId, staffId, nurse);
      }
      throw fail(403, '3106', "Cannot access another user's data");
    },
    async getRecord(auth, rawId) {
      const row = await repository.readRecord(db(), identifier(rawId));
      if (!row) throw notFound();
      await assertRecordReadable(auth, row);
      return row;
    },

    // ---- medrec* writes ----
    async createRecord(auth, body) {
      const input = createRecordInput(body);
      const ownPatientId = auth?.patient_id ? String(auth.patient_id) : null;
      const isPatientSelfCreate = Boolean(
        ownPatientId
        && (
          !auth?.staff_id
          || (!input.patientId && input.templateRef.by === 'builtin')
          || (input.patientId === ownPatientId && auth?.role_name !== 'bac_si')
        ),
      );
      const isStaff = Boolean(auth?.staff_id) && !isPatientSelfCreate;
      let patientId = input.patientId;
      if (isStaff) {
        assertTreatingDoctorRole(auth);
        if (!patientId) throw fail(400, '2001', 'Missing patient_id');
        if (patientId === String(auth.staff_id) || (ownPatientId && patientId === ownPatientId)) {
          throw fail(403, '3101', 'Cannot create or assign your own medical record');
        }
      } else {
        if (!ownPatientId) throw fail(403, '3101', 'Permission denied');
        if (patientId && patientId !== ownPatientId) throw fail(403, '3106', "Cannot access another user's data");
        if (input.templateRef.by !== 'builtin') throw fail(403, '3103', 'Doctor permission required for this template');
        if (input.roomId !== null || input.classificationFormId !== null || input.answersMap !== null) {
          throw fail(400, '2003', 'Unsupported fields for patient record creation');
        }
        patientId = ownPatientId;
      }
      if (input.templateRef.by === 'builtin' && input.answersMap !== null) {
        throw fail(400, '2003', 'answers require a dynamic BENH_AN template');
      }

      return tx(async (client) => {
        await setActorContext(client, auth);
        if (!await repository.patientExists(client, patientId)) {
          throw fail(404, '4001', 'Patient not found');
        }
        if (isStaff && !await repository.isAssignedToPatient(client, patientId, String(auth.staff_id))) {
          throw fail(403, '3105', 'Doctor not assigned to this patient');
        }

        let created;
        let resolvedTemplateId = null;
        if (input.templateRef.by === 'builtin') {
          created = await repository.insertStandardRecord(client, {
            patientId,
            kind: input.templateRef.value,
          });
        } else {
          const template = await repository.resolveBenhAnTemplate(client, input.templateRef);
          if (!template || template.type !== 'BENH_AN') throw fail(404, '4101', 'Template not found');
          if (template.status !== 'DANG_DUNG') throw fail(409, '4105', 'Template is not published');
          if (template.visibility !== 'CONG_KHAI' && String(template.created_by || '') !== String(auth.staff_id || '')) {
            throw fail(403, '3103', 'Private template belongs to another doctor');
          }
          resolvedTemplateId = template.id;
          created = await repository.insertCustomRecord(client, {
            patientId,
            templateId: resolvedTemplateId,
          });
        }

        let visitId = null;
        let formId = null;
        if (isStaff) {
          const staffId = String(auth.staff_id);
          const firstVisit = await repository.createFirstVisit(client, {
            recordId: created.id,
            staffId,
            kind: created.kind,
            initialTemplateId: resolvedTemplateId,
            roomId: input.roomId,
            date: today(),
          });
          visitId = firstVisit?.visitId || null;

          if (created.kind === 'TUY_CHINH' && visitId) {
            formId = await repository.findVisitFormId(client, created.id, visitId);
          }

          if (input.answersMap) {
            if (!formId && resolvedTemplateId) {
              const form = await formsRepo.createRecordForm(client, {
                templateId: resolvedTemplateId,
                type: 'BENH_AN',
                patientId,
                recordId: created.id,
                visitId,
                responderId: String(auth.person_id || auth.staff_id),
              });
              formId = form?.id || null;
            }
            if (formId) {
              const resolvedAnswers = await formsRepo.resolveAnswersQuestionCodes(client, resolvedTemplateId, input.answersMap);
              await formsRepo.saveAnswers(client, formId, resolvedAnswers);
            }
          }

          if (input.classificationFormId) {
            await formsRepo.confirmClassification(client, {
              formId: input.classificationFormId,
              recordId: created.id,
              staffId,
            });
          }
        }

        const row = await repository.readRecord(client, created.id);
        return {
          row,
          visit_id: visitId,
          form_id: formId,
        };
      });
    },

    async accept(auth, rawId) {
      assertTreatingDoctorRole(auth);
      const id = identifier(rawId), staffId = String(auth.staff_id);
      return tx(async (client) => {
        const record = await repository.lockRecord(client, id);
        if (!record) throw notFound();
        if (String(record.patient_id) === staffId || (auth?.patient_id && String(record.patient_id) === String(auth.patient_id))) {
          throw fail(403, '3101', 'Cannot accept your own medical record');
        }
        if (['completed', 'cancelled'].includes(record.status) || (record.status === 'pending' && !record.has_visit)) throw fail(409, '4004', 'Medical record not in pending status');
        if (record.status !== 'draft' || record.has_visit) {
          // Same 409/4005 (1010); only the message tells the caller whether they already hold the record.
          const mine = await repository.isAssigned(client, id, staffId);
          throw fail(409, '4005', mine ? 'Medical record already accepted by you' : 'Medical record already accepted by another doctor');
        }
        if (record.kind === 'TUY_CHINH') {
          await setActorContext(client, auth);
        }
        await repository.createFirstVisit(client, {
          recordId: id,
          staffId,
          kind: record.kind,
          initialTemplateId: record.initial_template_id ?? null,
          date: today(),
        });
        await publishPatientNotificationSafely(client, {
          patientId: record.patient_id,
          type: 'HE_THONG',
          title: 'Hồ sơ bệnh án đã được bác sĩ tiếp nhận',
          content: `Hồ sơ #${id} đã chuyển sang trạng thái đang khám.`,
          data: { medical_record_id: id, assigned_doctor_id: staffId, status: 'in_progress' },
        });
        return { medical_record_id: id, assigned_doctor_id: staffId, status: 'in_progress' };
      });
    },
    // `rules` = { fields, statuses } of the calling route (PUT: completed|cancelled with instructions/reason; PATCH: cancelled only).
    async close(auth, rawId, body, rules) {
      const id = identifier(rawId), staffId = auth.staff_id ? String(auth.staff_id) : null;
      const patientId = auth.patient_id ? String(auth.patient_id) : null;
      const actorPersonId = String(auth.person_id || auth.staff_id || auth.patient_id);
      const { status, instructions, reason } = closeInput(body, rules);
      if (status === 'cancelled' && instructions !== undefined) {
        throw fail(400, '2003', 'Cannot set instructions when cancelling a medical record');
      }
      return tx(async (client) => {
        const record = await repository.lockRecord(client, id);
        if (!record) throw notFound();
        const mine = staffId ? await repository.isAssigned(client, id, staffId) : false;
        const isOwner = Boolean(patientId && patientId === record.patient_id);
        const allowOwnerCancel = status === 'cancelled' && instructions === undefined && isOwner;
        const actingAsPatientOwnerCancel = !mine && allowOwnerCancel;
        if (staffId && !actingAsPatientOwnerCancel) assertTreatingDoctorRole(auth);
        if (!staffId && !isOwner) throw fail(403, '3106', "Cannot access another user's data");
        if (staffId && !mine && !allowOwnerCancel) throw fail(403, '3105', 'Doctor not assigned to this record');
        if (record.status === 'completed') throw fail(409, '4003', 'Medical record already completed');
        if (record.status === 'cancelled') throw fail(409, '4009', 'Invalid medical record status');
        if (!mine && isOwner && (record.status !== 'draft' || record.has_visit)) throw fail(403, '3101', 'Permission denied');
        if (status === 'cancelled') {
          const cancelled = await repository.cancelRecord(client, id, actorPersonId, reason);
          if (!cancelled) throw fail(409, '4009', 'Invalid medical record status');
        } else {
          if (status === 'completed' && record.status !== 'in_progress' && !(record.status === 'draft' && record.has_visit)) {
            throw fail(409, '4009', 'Medical record must be in progress before completing');
          }
          await repository.setRecordStatus(client, id, status);
        }
        if (typeof instructions === 'string') await repository.setLatestInstructions(client, id, staffId, instructions);
        if (staffId && !actingAsPatientOwnerCancel) {
          await publishPatientNotificationSafely(client, {
            patientId: record.patient_id,
            type: 'HE_THONG',
            title: status === 'completed' ? 'Hồ sơ bệnh án đã hoàn thành' : 'Hồ sơ bệnh án đã được hủy',
            content: typeof instructions === 'string' && instructions.trim() ? instructions.trim() : null,
            data: { medical_record_id: id, status },
          });
        }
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
        if (record.status === 'completed') throw fail(409, '4009', 'Completed medical record cannot be cancelled');
        const cancelled = await repository.cancelRecord(client, id, actorPersonId, reason);
        if (!cancelled) throw fail(409, '4009', 'Medical record already cancelled');
      });
      return {};
    },
  };
}

module.exports = { createSheetRecordService };
