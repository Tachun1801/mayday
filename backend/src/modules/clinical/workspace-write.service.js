const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { DEFAULT_ACTION_PERMISSIONS } = require('../../config/auth');
const { identifier } = require('./clinical.validation');
const { hasCapability } = require('./workstation-nav.service');
const validate = require('./clinical-write.validation');
const clinicalWriteRepo = require('./clinical-write.repository');
const { lockAssignedRecord } = require('./record-workflow.repository');
const { assertTreatingDoctorRole } = require('./record-access');
const { findProvocationTypesByIds } = require('./chronic-scales.repository');
const { invalidOtherCause } = require('./chronic-scales.validation');
const { createFormsRepository, setActorContext } = require('../forms/forms.repository');
const { publishPatientNotification, publishPatientNotificationSafely } = require('../notifications/notifications.publisher');
const { serialize } = require('./clinical.service');
const wsValidate = require('./workspace-write.validation');
const wsRepo = require('./workspace-write.repository');

function requireStaff(principal) {
  if (!principal?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
  return identifier(String(principal.staff_id));
}

function mapWorkspaceP0001(error) {
  const text = String(error?.message || '').toLowerCase();
  if (text.includes('không tìm thấy') || text.includes('khong tim thay') || text.includes('không tồn tại') || text.includes('khong ton tai')) {
    return new HttpError(404, '4001', 'Clinical resource not found');
  }
  if (text.includes('không có quyền') || text.includes('khong co quyen') || text.includes('chỉ bác sĩ') || text.includes('chi bac si')) {
    return new HttpError(403, '3103', 'Doctor permission required');
  }
  if (text.includes('đã nộp') || text.includes('da nop') || text.includes('đã hủy') || text.includes('da huy')
      || text.includes('đã hoàn tất') || text.includes('da hoan tat') || text.includes('đã có kết quả')
      || text.includes('khóa') || text.includes('da khoa') || text.includes('bi khoa') || text.includes('locked')) {
    return new HttpError(409, '4009', 'Clinical resource state conflict');
  }
  return validate.invalid();
}

async function runWorkspaceTx(pool, operation) {
  if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable');
  try {
    return serialize(await withTransaction(pool, operation));
  } catch (error) {
    if (error.code === '42501') throw new HttpError(403, '3103', 'Doctor permission required for this template');
    if (error.code === 'P0001') throw mapWorkspaceP0001(error);
    if (['23505', '40001', '40P01'].includes(error.code)) throw new HttpError(409, '2003', 'Conflicting clinical data');
    if (['23503', '23514', '23502', '22001', '22003', '22007', '22008', '22P02', '22015'].includes(error.code)) {
      throw validate.invalid();
    }
    throw error;
  }
}

function createWorkspaceWriteService({ pool, actionPermissions = DEFAULT_ACTION_PERMISSIONS } = {}) {
  const formsRepo = pool ? createFormsRepository(pool) : null;

  function can(principal, action) {
    return hasCapability(principal, action, actionPermissions);
  }

  async function saveFormAnswersInTx(client, principal, record, recordId, fallbackVisitId, rawFormAnswers) {
    await setActorContext(client, principal);
    const { formId, templateId, visitId: explicitVisitId, answersMap } = wsValidate.validateFormAnswersBranch(rawFormAnswers);
    const staffIdStr = String(principal.staff_id);
    const responderId = String(principal.person_id || principal.staff_id);
    const targetVisitId = explicitVisitId || fallbackVisitId;
    if (targetVisitId) {
      await clinicalWriteRepo.lockVisit(client, recordId, String(targetVisitId), staffIdStr);
    }
    let form;
    if (formId) {
      form = await formsRepo.findRecordFormById(client, formId, recordId);
      if (!form) throw new HttpError(404, '4001', 'Answer form not found on this medical record');
      if (form.type === 'PHAN_LOAI') {
        throw new HttpError(400, '2003', 'PHAN_LOAI forms must be submitted through the classification workflow');
      }
      if (form.status !== 'DANG_TRA_LOI') throw new HttpError(409, '4009', 'Answer form already submitted');
    } else if (templateId) {
      const template = await formsRepo.findTemplate(client, templateId);
      if (!template) throw new HttpError(404, '4101', 'Template not found');
      if (template.type === 'PHAN_LOAI') {
        throw new HttpError(400, '2003', 'PHAN_LOAI templates must be submitted through the classification workflow');
      }
      const resolvedVisitId = template.type === 'BENH_AN'
        ? (targetVisitId || await formsRepo.findDoctorLatestVisit(client, recordId, staffIdStr))
        : null;
      form = await formsRepo.findDraftFormForTemplate(
        client,
        recordId,
        templateId,
        resolvedVisitId,
        { matchNullVisit: template.type !== 'BENH_AN' },
      );
      if (!form) {
        if (template.status !== 'DANG_DUNG') throw new HttpError(409, '4105', 'Template is not published');
        if (template.type === 'BENH_AN') {
          if (template.visibility !== 'CONG_KHAI' && String(template.created_by) !== staffIdStr) {
            throw new HttpError(403, '3103', 'Doctor permission required for this template');
          }
          if (!resolvedVisitId) {
            throw new HttpError(409, '4004', 'Medical record has no active visit for this doctor');
          }
        }
        form = await formsRepo.createRecordForm(client, {
          templateId: template.id,
          type: template.type,
          patientId: record.patient_id,
          recordId,
          visitId: resolvedVisitId,
          responderId,
        });
      }
    } else {
      const drafts = await formsRepo.findSingleDraftFormForRecord(client, recordId);
      if (drafts.length !== 1) throw new HttpError(400, '2001', 'Specify form_id or template_id');
      form = drafts[0];
      if (form.type === 'PHAN_LOAI') {
        throw new HttpError(400, '2003', 'PHAN_LOAI forms must be submitted through the classification workflow');
      }
    }
    if (form.visit_id != null && String(form.visit_id) !== String(targetVisitId || '')) {
      await clinicalWriteRepo.lockVisit(client, recordId, String(form.visit_id), staffIdStr);
    }
    const resolved = await formsRepo.resolveAnswersQuestionCodes(client, form.template_id, answersMap);
    await formsRepo.saveAnswers(client, form.id, resolved);
    return form.id;
  }

  return {
    async saveWorkspace(principal, rawRecordId, body) {
      const staffId = requireStaff(principal);
      assertTreatingDoctorRole(principal);
      const recordId = identifier(rawRecordId);
      const { visitId, raw } = wsValidate.parseWorkspaceEnvelope(body);

      const patientBranch = raw.patient !== undefined ? wsValidate.validatePatientBranch(raw.patient) : null;
      if (patientBranch && !can(principal, 'patients.write')) {
        throw new HttpError(403, '3101', 'Permission denied');
      }

      const needsVisitLock = Boolean(
        raw.visit !== undefined
        || raw.vitals !== undefined
        || raw.lesion_details !== undefined
        || raw.uas_assessment !== undefined
        || raw.proms !== undefined
        || raw.provocation_test !== undefined
        || raw.lab_result !== undefined,
      );
      if (needsVisitLock && !visitId) throw validate.invalid();

      const vitalsBranch = raw.vitals !== undefined ? wsValidate.validateVitalsBranch(raw.vitals) : null;
      const uasBranch = raw.uas_assessment !== undefined
        ? wsValidate.validateUasAssessmentBranch(raw.uas_assessment)
        : null;
      const promsBranch = raw.proms !== undefined ? wsValidate.validatePromsBranch(raw.proms) : null;
      const provocationBranch = raw.provocation_test !== undefined
        ? wsValidate.validateProvocationBranch(raw.provocation_test)
        : null;

      return runWorkspaceTx(pool, async (client) => {
        let preLockedPatientId = null;
        if (patientBranch) {
          const candidatePatientId = await wsRepo.findRecordPatientId(client, recordId, staffId);
          if (candidatePatientId) {
            if (!await wsRepo.lockPatientForWorkspace(client, candidatePatientId, recordId, staffId)) {
              throw new HttpError(404, '4001', 'Patient not found');
            }
            preLockedPatientId = String(candidatePatientId);
          }
        }
        const record = await lockAssignedRecord(client, recordId, staffId);
        if (!record) throw new HttpError(404, '4001', 'Medical record not found');
        if (!['draft', 'in_progress'].includes(record.status)) {
          throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
        }
        if (!['CAP', 'MAN', 'TUY_CHINH'].includes(record.loai_benh_an)) {
          throw new Error('Invalid persisted record type');
        }

        const recordType = record.loai_benh_an;
        if ((uasBranch || promsBranch || provocationBranch) && recordType !== 'MAN') {
          throw validate.invalid();
        }
        const recordBranch = raw.record !== undefined ? wsValidate.validateRecordBranch(recordType, raw.record) : null;
        const visitBranch = raw.visit !== undefined ? wsValidate.validateVisitBranch(recordType, raw.visit) : null;
        const historyBranch = raw.history !== undefined
          ? wsValidate.validateHistoryBranch(recordType, raw.history)
          : null;
        const lesionBranch = raw.lesion_details !== undefined
          ? wsValidate.validateLesionDetailsBranch(recordType, raw.lesion_details)
          : null;
        const labBranch = raw.lab_result !== undefined
          ? wsValidate.validateLabResultBranch(recordType, raw.lab_result)
          : null;

        const updatedSections = [];

        if (patientBranch) {
          if (preLockedPatientId !== String(record.patient_id)) {
            throw new HttpError(409, '2003', 'Medical record assignment changed concurrently; please retry');
          }
          await clinicalWriteRepo.updateFields(client, 'nguoi', 'ma_nguoi', record.patient_id, patientBranch.person);
          await clinicalWriteRepo.updateFields(client, 'benhnhan', 'ma_benh_nhan', record.patient_id, patientBranch.patient);
          updatedSections.push('patient');
        }

        let lockedVisit = null;
        if (needsVisitLock) {
          lockedVisit = await clinicalWriteRepo.lockVisit(client, recordId, visitId, staffId);
        }

        if (recordBranch) {
          if (recordType === 'TUY_CHINH') await setActorContext(client, principal);
          await clinicalWriteRepo.updateFields(client, 'hosobenhan', 'ma_ho_so', recordId, recordBranch.common);
          if (recordBranch.subtypeTable) {
            await clinicalWriteRepo.updateFields(client, recordBranch.subtypeTable, 'ma_ho_so', recordId, recordBranch.detail);
          }
          updatedSections.push('record');
        }

        if (visitBranch) {
          if (recordType === 'TUY_CHINH') await setActorContext(client, principal);
          await clinicalWriteRepo.updateFields(client, 'phienkham', 'ma_phien_kham', visitId, visitBranch.common);
          if (visitBranch.subtypeTable) {
            await clinicalWriteRepo.updateFields(client, visitBranch.subtypeTable, 'ma_phien_kham', visitId, visitBranch.detail);
          }
          const nextFollowUp = visitBranch.common.ngay_hen_tai_kham;
          if (nextFollowUp && nextFollowUp !== (lockedVisit?.ngay_hen_tai_kham ?? null)) {
            await wsRepo.publishFollowUpNotification(client, {
              patientId: record.patient_id,
              recordId,
              visitId,
              followUpDate: nextFollowUp,
            });
          }
          updatedSections.push('visit');
        }

        if (historyBranch) {
          for (const section of historyBranch) {
            const existing = await clinicalWriteRepo.historyRow(client, section.table, section.key, recordId);
            if (existing) {
              await clinicalWriteRepo.updateFields(client, section.table, section.key, existing.id, section.fields);
            } else {
              await clinicalWriteRepo.insertFields(client, section.table, { ma_ho_so: recordId }, section.fields);
            }
          }
          updatedSections.push('history');
        }

        if (vitalsBranch) {
          await wsRepo.upsertVitals(client, visitId, staffId, vitalsBranch);
          updatedSections.push('vitals');
        }

        if (lesionBranch) {
          if (lesionBranch.kind === 'MAN') {
            await wsRepo.syncChronicWhealLesions(client, visitId, lesionBranch.items);
          } else {
            await wsRepo.syncAcuteLesions(client, visitId, lesionBranch.items);
          }
          updatedSections.push('lesion_details');
        }

        if (uasBranch) {
          if (uasBranch.clear) {
            await wsRepo.deleteUasAssessment(client, visitId);
          } else {
            const assessorId = identifier(String(principal.person_id || principal.staff_id));
            await wsRepo.upsertUasAssessment(client, visitId, assessorId, uasBranch);
          }
          updatedSections.push('uas_assessment');
        }

        if (promsBranch) {
          if (promsBranch.clear) {
            await wsRepo.deleteProms(client, visitId);
          } else {
            const preserveActLegacy = !Object.hasOwn(raw.proms || {}, 'act_diem_legacy');
            await wsRepo.upsertProms(client, visitId, promsBranch, { preserveActLegacy });
          }
          updatedSections.push('proms');
        }

        if (provocationBranch) {
          let enrichedItems = [];
          if (provocationBranch.items.length) {
            const uniqueTypeIds = [...new Set(provocationBranch.items.map((item) => item.loai_nghiem_phap))];
            const typeRows = await findProvocationTypesByIds(client, uniqueTypeIds);
            const typeMap = new Map(typeRows.map((row) => [String(row.id), Boolean(row.la_can_nguyen_khac)]));
            enrichedItems = provocationBranch.items.map((item) => {
              if (!typeMap.has(item.loai_nghiem_phap)) throw invalidOtherCause();
              const isOther = typeMap.get(item.loai_nghiem_phap);
              if (isOther && item.can_nguyen_khac_ten === null) throw invalidOtherCause();
              if (!isOther && item.can_nguyen_khac_ten !== null) throw invalidOtherCause();
              return { ...item, la_can_nguyen_khac: isOther };
            });
          }
          await wsRepo.upsertProvocationSession(client, visitId, {
            ...provocationBranch,
            items: enrichedItems,
          });
          updatedSections.push('provocation_test');
        }

        let fulfilledLabItems = 0;
        if (labBranch) {
          const { resultId, inserted } = await wsRepo.upsertLabResult(client, visitId, recordType, labBranch);
          if (labBranch.autoFulfillOrders) {
            await setActorContext(client, principal);
            fulfilledLabItems = await wsRepo.fulfillPendingLabOrders(client, {
              recordId,
              visitId,
              staffId,
              resultId,
              subtypeTable: labBranch.subtypeTable,
            });
          }
          if (inserted || fulfilledLabItems > 0) {
            await publishPatientNotificationSafely(client, {
              patientId: record.patient_id,
              type: 'KET_QUA_CAN_LAM_SANG',
              title: 'Đã có kết quả cận lâm sàng',
              data: {
                medical_record_id: recordId,
                visit_id: String(visitId),
                result_id: String(resultId),
              },
            });
          }
          updatedSections.push('lab_result');
        }

        if (raw.form_answers !== undefined) {
          await saveFormAnswersInTx(client, principal, record, recordId, visitId, raw.form_answers);
          updatedSections.push('form_answers');
        }

        return {
          record_id: recordId,
          visit_id: visitId,
          updated_sections: updatedSections,
          fulfilled_lab_items: fulfilledLabItems,
        };
      });
    },

    async remindDiary(principal, rawRecordId, body) {
      const staffId = requireStaff(principal);
      assertTreatingDoctorRole(principal);
      const recordId = identifier(rawRecordId);
      const input = wsValidate.validateDiaryReminderInput(body);

      return runWorkspaceTx(pool, async (client) => {
        const record = await lockAssignedRecord(client, recordId, staffId);
        if (!record) throw new HttpError(404, '4001', 'Medical record not found');
        if (!['draft', 'in_progress'].includes(record.status)) {
          throw new HttpError(409, record.status === 'completed' ? '4003' : '4009', 'Medical record is not writable');
        }
        if (record.loai_benh_an !== 'MAN') {
          throw validate.invalid();
        }
        if (await wsRepo.hasDiaryReminderToday(client, record.patient_id, recordId)) {
          throw new HttpError(409, '4005', 'Diary reminder already sent today');
        }

        const kindLabel = input.kind === 'AAS'
          ? 'nhật ký phù mạch AAS'
          : input.kind === 'CA_HAI'
            ? 'nhật ký UAS7 và AAS'
            : 'nhật ký điểm mề đay UAS7';
        const defaultMessage = `Bác sĩ điều trị nhắc bạn ghi nhận ${kindLabel} hôm nay trước buổi tái khám.`;
        const published = await publishPatientNotification(client, {
          patientId: record.patient_id,
          type: 'NHAC_NHAT_KY',
          title: 'Nhắc ghi nhật ký theo dõi mề đay',
          content: input.note ? `${defaultMessage} Lời nhắn: ${input.note}` : defaultMessage,
          data: {
            medical_record_id: recordId,
            kind: input.kind,
          },
        });
        if (!published?.id) {
          throw new HttpError(409, '4009', 'Patient does not have an active portal account');
        }
        return {
          notification_id: published.id,
          record_id: recordId,
          kind: input.kind,
        };
      });
    },
  };
}

module.exports = { createWorkspaceWriteService };
