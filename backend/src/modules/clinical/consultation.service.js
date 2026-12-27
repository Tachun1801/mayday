const { HttpError } = require('../../shared/errors');
const { identifier, pagination } = require('./clinical.validation');
const { assertConsultationPorts } = require('./consultation.contract');
const {
  toAcceptedConsultationDto,
  toCreatedConsultationDto,
  toPatchedConsultationDto,
  toQueuePageDto,
} = require('./consultation.mapper');
const {
  validateAcceptConsultation,
  validateCreateConsultation,
  validatePatchConsultation,
} = require('./consultation.validation');
const { assertTreatingDoctorRole } = require('./record-access');

function requirePatientId(principal) {
  if (!principal?.patient_id) throw new HttpError(403, '3101', 'Permission denied');
  return identifier(String(principal.patient_id));
}

function requireStaffId(principal) {
  if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
  return identifier(String(principal.staff_id));
}

function createConsultationService(ports) {
  assertConsultationPorts(ports);
  const { reads, uow } = ports;

  return {
    async create(principal, body) {
      const patientId = requirePatientId(principal);
      const { kind, recordFields, personalHistory } = validateCreateConsultation(body);
      return uow.run(async ({ records, histories }) => {
        const record = await records.createDraft({ patientId, kind, recordFields });
        if (record.status !== 'draft') throw new Error('Unexpected initial consultation status');
        if (Object.keys(personalHistory).length) {
          await histories.patchPersonal(record.id, personalHistory);
        }
        return toCreatedConsultationDto(record);
      });
    },

    async patch(principal, id, body) {
      const patientId = requirePatientId(principal);
      const recordId = identifier(id);
      const { recordFields, personalHistory } = validatePatchConsultation(body);
      return uow.run(async ({ records, histories }) => {
        const record = await records.lockOwned(recordId, patientId);
        if (!record) throw new HttpError(404, '4001', 'Medical record not found');
        if (record.status !== 'draft' || await records.hasAnyVisit(recordId)) {
          throw new HttpError(
            409,
            record.status === 'completed' ? '4003' : '4009',
            'Consultation already accepted or no longer editable',
          );
        }
        if (Object.keys(recordFields).length) {
          await records.patchSelfReport(recordId, recordFields);
        }
        if (Object.keys(personalHistory).length) {
          await histories.patchPersonal(recordId, personalHistory);
        }
        return toPatchedConsultationDto(recordId);
      });
    },

    async queue(principal, query = {}) {
      requireStaffId(principal);
      if (principal?.role_name && !['bac_si', 'dieu_duong'].includes(principal.role_name)) {
        throw new HttpError(403, '3103', 'Clinical role required');
      }
      const paging = pagination(query);
      const result = await reads.listQueue(paging);
      return toQueuePageDto(result);
    },

    async accept(principal, id, body) {
      const staffId = requireStaffId(principal);
      assertTreatingDoctorRole(principal);
      const recordId = identifier(id);
      const { visit } = validateAcceptConsultation(body);
      return uow.run(async ({ records, staff, visits, notifications }) => {
        const record = await records.lockUnassigned(recordId);
        if (!record) throw new HttpError(404, '4001', 'Medical record not found');
        if (String(record.patientId) === String(staffId) || (principal?.patient_id && String(record.patientId) === String(principal.patient_id))) {
          throw new HttpError(403, '3101', 'Cannot accept your own medical record');
        }
        if (!['CAP', 'MAN', 'TUY_CHINH'].includes(record.kind)) throw new Error('Invalid persisted consultation record type');
        if (record.status !== 'draft' || await records.hasAnyVisit(recordId)) {
          throw new HttpError(
            409,
            record.status === 'completed' ? '4003' : '2003',
            'Consultation already accepted or not eligible',
          );
        }
        await staff.assertOwnBranchRoom(staffId, visit.ma_phong_kham);
        const createdVisit = await visits.createInitial({
          recordId: record.id,
          staffId,
          kind: record.kind,
          templateId: record.initialTemplateId ?? null,
          date: visit.ngay_kham,
          roomId: visit.ma_phong_kham,
        });
        if (records.markInProgress) {
          await records.markInProgress(record.id);
        }
        if (notifications?.publishAccepted) {
          await notifications.publishAccepted({
            patientId: record.patientId,
            recordId: record.id,
            staffId,
          });
        }
        return toAcceptedConsultationDto({
          patientId: record.patientId,
          recordId: record.id,
          visitId: createdVisit.visitId,
          status: 'in_progress',
        });
      });
    },
  };
}

module.exports = { createConsultationService };
