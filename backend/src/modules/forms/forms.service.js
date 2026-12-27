const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { assertTreatingDoctorRole, isNurse } = require('../clinical/record-access');
const { createFormsRepository, setActorContext } = require('./forms.repository');
const {
  bigintId,
  listTemplatesFilter,
  createTemplateInput,
  updateTemplateInput,
  updateVisibilityInput,
  copyTemplateInput,
  createSectionInput,
  updateSectionInput,
  createQuestionInput,
  updateQuestionInput,
  putAnswersInput,
  classifyInput,
  confirmClassificationInput,
  evaluateSuggestedRecordType,
} = require('./forms.validation');

function mapDbError(error, { dupCode = '2003', lockCode = '4105' } = {}) {
  if (error.code === '42501') return new HttpError(403, '3103', 'Doctor permission required for this template');
  if (error.code === '23505') return new HttpError(409, dupCode, 'Duplicate form resource');
  if (['23503', '23001'].includes(error.code)) return new HttpError(409, lockCode, 'Form resource is in use or references missing parent');
  if (error.code === 'P0001') {
    const msg = error.message || '';
    if (/Chưa trả lời câu bắt buộc/i.test(msg)) return new HttpError(400, '4006', msg);
    if (/Câu hỏi .* không thuộc mẫu/i.test(msg)) return new HttpError(404, '4008', 'Unknown question code');
    if (/Chưa có bộ câu hỏi phân loại/i.test(msg)) return new HttpError(404, '4101', 'No active classification template');
    if (/Không có hồ sơ|không tồn tại/i.test(msg)) return new HttpError(404, '4001', 'Classification form or record not found');
    if (/đã được bác sĩ chốt/i.test(msg)) return new HttpError(409, '4009', 'Classification form already confirmed');
    if (/mã mới|đã thuộc loại hoặc tác giả khác/i.test(msg)) return new HttpError(409, dupCode, 'Duplicate form resource');
    if (/NHAP|đã phát hành|đã nộp/i.test(msg)) return new HttpError(409, lockCode, 'Form resource cannot be modified in its current state');
    return new HttpError(400, '2003', 'Invalid form parameter');
  }
  if (['23514', '23502', '22001', '22003', '22P02', '22007', '22P05'].includes(error.code)) return new HttpError(400, '2003', 'Invalid form parameter value');
  if (['40001', '40P01'].includes(error.code)) return new HttpError(409, '2003', 'Conflicting form update');
  return error;
}

function createFormsService(pool) {
  const repository = createFormsRepository(pool);
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };

  function assertBenhAnOwner(auth, type, createdBy) {
    if (type !== 'BENH_AN' || !createdBy) return;
    const actorId = String(auth?.person_id || auth?.staff_id || '');
    if (String(createdBy) !== actorId) {
      throw new HttpError(403, '3103', 'Doctor permission required for this template');
    }
  }

  async function assertRecordReadable(auth, record, recordId) {
    const isOwner = Boolean(auth?.patient_id && String(auth.patient_id) === String(record.patient_id));
    if (isOwner) return;
    if (auth?.staff_id) {
      const staffId = String(auth.staff_id);
      const mine = await repository.isAssignedDoctor(db(), recordId, staffId)
        || (isNurse(auth) && await repository.isBranchVisible(db(), recordId, staffId));
      if (!mine) throw new HttpError(403, '3105', 'Doctor not assigned to this record');
      return;
    }
    throw new HttpError(403, '3106', "Cannot access another user's data");
  }

  return {
    async listTypes() {
      db();
      return { items: await repository.listTypes() };
    },

    async listTemplates(auth, query) {
      const filter = listTemplatesFilter(query);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          return { items: await repository.listTemplates(client, filter) };
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async getTemplate(auth, rawId) {
      const id = bigintId(rawId);
      let tree;
      try {
        tree = await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          return repository.getTemplateTree(client, id);
        });
      } catch (error) {
        throw mapDbError(error);
      }
      if (!tree) throw new HttpError(404, '4101', 'Template not found');
      if ((tree.loai_mau || tree.type) === 'BENH_AN') {
        const actorId = String(auth?.staff_id || auth?.person_id || '');
        const isOwner = Boolean(tree.created_by && String(tree.created_by) === actorId);
        const isPublicActive = tree.visibility === 'CONG_KHAI' && (tree.trang_thai || tree.status) === 'DANG_DUNG';
        if (!isOwner && !isPublicActive) {
          throw new HttpError(403, '3103', 'Doctor permission required for this template');
        }
      }
      return tree;
    },

    async createTemplate(auth, body) {
      const input = createTemplateInput(body);
      const createdBy = String(auth?.staff_id || auth?.person_id || '');
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          return repository.createTemplate(client, { ...input, createdBy });
        });
      } catch (error) {
        if (error.code === '23503') throw new HttpError(400, '2003', 'Unknown template type');
        throw mapDbError(error, { dupCode: '4102' });
      }
    },

    async updateTemplate(auth, rawId, body) {
      const id = bigintId(rawId);
      const changes = updateTemplateInput(body);
      const actorId = String(auth?.staff_id || auth?.person_id || '');
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          if (changes.visibility !== undefined && existing.type !== 'BENH_AN') {
            throw new HttpError(400, '2003', 'visibility is only supported for BENH_AN templates');
          }
          if (existing.type === 'BENH_AN' && existing.created_by && String(existing.created_by) !== actorId) {
            throw new HttpError(403, '3103', 'Doctor permission required for this template');
          }
          const editsContent = changes.name !== undefined || changes.description !== undefined;
          if (editsContent && existing.status !== 'NHAP') {
            throw new HttpError(409, '4105', 'Published or retired template cannot be edited');
          }
          if (changes.visibility !== undefined && existing.status === 'NGUNG_DUNG') {
            throw new HttpError(409, '4105', 'Retired template visibility cannot be changed');
          }
          return repository.updateTemplate(client, id, changes);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async updateVisibility(auth, rawId, body) {
      const id = bigintId(rawId);
      const { visibility } = updateVisibilityInput(body);
      const actorId = String(auth?.staff_id || auth?.person_id || '');
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          if (existing.type !== 'BENH_AN') {
            throw new HttpError(400, '2003', 'visibility is only supported for BENH_AN templates');
          }
          if (existing.created_by && String(existing.created_by) !== actorId) {
            throw new HttpError(403, '3103', 'Doctor permission required for this template');
          }
          if (existing.status === 'NGUNG_DUNG') {
            throw new HttpError(409, '4105', 'Retired template visibility cannot be changed');
          }
          return repository.updateVisibility(client, id, visibility);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async copyTemplate(auth, rawId, body) {
      const id = bigintId(rawId);
      const { newCode } = copyTemplateInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const newId = await repository.copyTemplate(client, id, newCode);
          if (!newId) throw new HttpError(404, '4101', 'Template not found');
          const tree = await repository.getTemplateTree(client, newId);
          if (!tree) throw new HttpError(404, '4101', 'Copied template not found');
          return tree;
        });
      } catch (error) {
        throw mapDbError(error, { dupCode: '4102' });
      }
    },

    async publishTemplate(auth, rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          assertBenhAnOwner(auth, existing.type, existing.created_by);
          if (existing.status !== 'NHAP') throw new HttpError(409, '4105', 'Template is not in NHAP status');
          await repository.publishTemplate(client, id);
          return repository.getTemplateTree(client, id);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async retireTemplate(auth, rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          assertBenhAnOwner(auth, existing.type, existing.created_by);
          if (existing.status !== 'DANG_DUNG') throw new HttpError(409, '4105', 'Only active template can be retired');
          await repository.retireTemplate(client, id);
          return repository.getTemplateTree(client, id);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async deleteTemplate(auth, rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          assertBenhAnOwner(auth, existing.type, existing.created_by);
          if (existing.status !== 'NHAP') throw new HttpError(409, '4105', 'Active or retired template cannot be deleted');
          const deleted = await repository.deleteTemplate(client, id);
          if (!deleted) throw new HttpError(404, '4101', 'Template not found');
          return {};
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async createSection(auth, rawTemplateId, body) {
      const templateId = bigintId(rawTemplateId);
      const input = createSectionInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const template = await repository.findTemplate(client, templateId, true);
          if (!template) throw new HttpError(404, '4101', 'Template not found');
          assertBenhAnOwner(auth, template.type, template.created_by);
          if (template.status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot add sections to a published template');
          return repository.createSection(client, { templateId, ...input });
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async updateSection(auth, rawId, body) {
      const id = bigintId(rawId);
      const changes = updateSectionInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findSection(client, id, true);
          if (!existing) throw new HttpError(404, '4103', 'Section not found');
          assertBenhAnOwner(auth, existing.template_type, existing.template_created_by);
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot edit section of a published template');
          return repository.updateSection(client, id, changes);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async deleteSection(auth, rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findSection(client, id, true);
          if (!existing) throw new HttpError(404, '4103', 'Section not found');
          assertBenhAnOwner(auth, existing.template_type, existing.template_created_by);
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot delete section of a published template');
          await repository.deleteSection(client, id);
          return {};
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async createQuestion(auth, rawSectionId, body) {
      const sectionId = bigintId(rawSectionId);
      const input = createQuestionInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const section = await repository.findSection(client, sectionId, true);
          if (!section) throw new HttpError(404, '4103', 'Section not found');
          assertBenhAnOwner(auth, section.template_type, section.template_created_by);
          if (section.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot add questions to a published template');
          const question = await repository.createQuestion(client, {
            templateId: section.template_id,
            sectionId,
            ...input,
          });
          const options = input.options.length
            ? await repository.insertOptions(client, { questionId: question.id, questionType: input.type, options: input.options })
            : [];
          return { ...question, options };
        });
      } catch (error) {
        if (error.code === '23503') throw new HttpError(400, '2003', 'Invalid parent question reference');
        throw mapDbError(error);
      }
    },

    async updateQuestion(auth, rawId, body) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findQuestion(client, id, true);
          if (!existing) throw new HttpError(404, '4104', 'Question not found');
          assertBenhAnOwner(auth, existing.template_type, existing.template_created_by);
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot edit question of a published template');
          const { changes, options } = updateQuestionInput(body, existing.type, existing);
          if (changes.parentQuestionId != null) {
            const rows = await repository.listTemplateQuestionParents(client, existing.template_id);
            const parentById = new Map(rows.map((r) => [String(r.id), r.parent_id ? String(r.parent_id) : null]));
            let cursor = String(changes.parentQuestionId);
            const seen = new Set([String(existing.id)]);
            while (cursor) {
              if (seen.has(cursor)) {
                throw new HttpError(400, '2003', 'Question branching cannot form a cycle');
              }
              seen.add(cursor);
              cursor = parentById.get(cursor) || null;
            }
          }
          const updated = await repository.updateQuestion(client, id, changes);
          const updatedOptions = options !== undefined
            ? await repository.replaceOptions(client, { questionId: id, questionType: existing.type, options })
            : undefined;
          return updatedOptions !== undefined ? { ...updated, options: updatedOptions } : updated;
        });
      } catch (error) {
        if (error.code === '23503') throw new HttpError(400, '2003', 'Invalid parent question reference');
        throw mapDbError(error);
      }
    },

    async deleteQuestion(auth, rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const existing = await repository.findQuestion(client, id, true);
          if (!existing) throw new HttpError(404, '4104', 'Question not found');
          assertBenhAnOwner(auth, existing.template_type, existing.template_created_by);
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot delete question of a published template');
          await repository.deleteQuestion(client, id);
          return {};
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    // ---- medrec01, medrec02, medrec08, medrec10 ----
    async getClassifyQuestions() {
      db();
      const template = await repository.getClassifyQuestions();
      return template || { ma_mau: null, phan: [] };
    },

    async classifyRecord(auth, body) {
      const { patientId: requestedPatientId, answersMap } = classifyInput(body);
      if (!auth?.staff_id && requestedPatientId && String(requestedPatientId) !== String(auth?.patient_id)) {
        throw new HttpError(403, '3106', "Cannot access another user's data");
      }
      const patientId = auth?.staff_id ? requestedPatientId : (auth?.patient_id ? String(auth.patient_id) : null);
      if (auth?.staff_id && patientId) {
        assertTreatingDoctorRole(auth);
      }
      const responderId = String(auth?.person_id || auth?.staff_id || auth?.patient_id || '') || null;
      const ruleVersion = 'EAACI_6W_V1';
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          if (auth?.staff_id && patientId && !await repository.isAssignedToPatient(client, patientId, String(auth.staff_id))) {
            throw new HttpError(403, '3105', 'Doctor not assigned to this patient');
          }
          const formId = await repository.createClassificationForm(client, { patientId, responderId });
          if (!formId) throw new HttpError(404, '4101', 'No active classification template');
          const resolvedAnswers = await repository.resolveAnswersQuestionCodes(client, null, answersMap);
          await repository.saveAnswers(client, formId, resolvedAnswers);
          const suggestedType = evaluateSuggestedRecordType(resolvedAnswers);
          await repository.submitClassificationForm(client, { formId, suggestedType, ruleVersion });
          return {
            classification_form_id: String(formId),
            suggested_type: suggestedType,
            template_id: suggestedType,
            template_name: suggestedType === 'MAN' ? 'Bệnh án mề đay mạn tính' : 'Bệnh án mề đay cấp tính',
            rule_version: ruleVersion,
          };
        });
      } catch (error) {
        throw mapDbError(error, { lockCode: '4009' });
      }
    },

    async confirmClassification(auth, rawRecordId, body) {
      if (!auth?.staff_id) throw new HttpError(403, '3101', 'Permission denied');
      const recordId = bigintId(rawRecordId);
      const { formId } = confirmClassificationInput(body);
      const staffId = String(auth.staff_id);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const record = await repository.findRecord(client, recordId, true);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          if (!await repository.isAssignedDoctor(client, recordId, staffId)) {
            throw new HttpError(403, '3105', 'Doctor not assigned to this record');
          }
          if (record.status === 'completed') throw new HttpError(409, '4003', 'Medical record already completed');
          if (record.status === 'cancelled') throw new HttpError(409, '4009', 'Medical record is cancelled');
          await repository.confirmClassification(client, { formId, recordId, staffId });
          const comparison = await repository.findClassificationComparison(client, formId);
          return {
            medical_record_id: recordId,
            classification_form_id: formId,
            confirmed_by: staffId,
            comparison,
          };
        });
      } catch (error) {
        throw mapDbError(error, { lockCode: '4009' });
      }
    },

    async listClassifications(auth, rawRecordId) {
      const recordId = bigintId(rawRecordId);
      const record = await repository.findRecord(db(), recordId);
      if (!record) throw new HttpError(404, '4001', 'Medical record not found');
      await assertRecordReadable(auth, record, recordId);
      const items = await repository.listRecordClassifications(db(), recordId);
      return { medical_record_id: recordId, items };
    },

    async getRecordAnswers(auth, rawRecordId) {
      const recordId = bigintId(rawRecordId);
      const record = await repository.findRecord(db(), recordId);
      if (!record) throw new HttpError(404, '4001', 'Medical record not found');
      await assertRecordReadable(auth, record, recordId);
      const forms = await repository.listRecordAnswers(recordId);
      return { medical_record_id: recordId, forms };
    },

    async putRecordAnswers(auth, rawRecordId, body) {
      const recordId = bigintId(rawRecordId);
      const { formId, templateId, visitId, answersMap } = putAnswersInput(body);
      const responderId = String(auth.person_id || auth.staff_id || auth.patient_id);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const record = await repository.findRecord(client, recordId, true);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          const isOwner = Boolean(auth?.patient_id && String(auth.patient_id) === String(record.patient_id));
          const mine = auth?.staff_id ? await repository.isAssignedDoctor(client, recordId, String(auth.staff_id)) : false;
          if (!isOwner && !mine) {
            throw auth?.staff_id
              ? new HttpError(403, '3105', 'Doctor not assigned to this record')
              : new HttpError(403, '3106', "Cannot access another user's data");
          }
          if (record.status === 'completed') throw new HttpError(409, '4003', 'Medical record already completed');
          if (record.status === 'cancelled') throw new HttpError(409, '4009', 'Medical record is cancelled');

          let form;
          if (formId) {
            form = await repository.findRecordFormById(client, formId, recordId);
            if (!form) throw new HttpError(404, '4001', 'Answer form not found on this medical record');
            if (form.type === 'PHAN_LOAI') {
              throw new HttpError(400, '2003', 'PHAN_LOAI forms must be submitted through the classification workflow');
            }
          } else if (templateId) {
            const template = await repository.findTemplate(client, templateId);
            if (template?.type === 'PHAN_LOAI') {
              throw new HttpError(400, '2003', 'PHAN_LOAI templates must be submitted through the classification workflow');
            }
            let resolvedVisitId = visitId;
            if (template?.type === 'BENH_AN' && auth?.staff_id) {
              if (resolvedVisitId) {
                const ownedVisit = await repository.lockDoctorVisit(client, recordId, String(resolvedVisitId), String(auth.staff_id));
                if (!ownedVisit) throw new HttpError(404, '4001', 'Visit not found for this doctor');
              } else {
                resolvedVisitId = await repository.findDoctorLatestVisit(client, recordId, String(auth.staff_id));
              }
            }
            const lookupVisitId = template?.type === 'BENH_AN' ? resolvedVisitId : null;
            form = await repository.findDraftFormForTemplate(
              client,
              recordId,
              templateId,
              lookupVisitId,
              { matchNullVisit: Boolean(template && template.type !== 'BENH_AN') },
            );
            if (form?.type === 'PHAN_LOAI') {
              throw new HttpError(400, '2003', 'PHAN_LOAI forms must be submitted through the classification workflow');
            }
            if (!form) {
              if (!template) throw new HttpError(404, '4101', 'Template not found');
              if (template.status !== 'DANG_DUNG') throw new HttpError(409, '4105', 'Template is not published');
              if (template.type === 'BENH_AN') {
                if (!auth?.staff_id) throw new HttpError(403, '3103', 'Only the examining doctor can create a BENH_AN form');
                if (template.visibility !== 'CONG_KHAI' && String(template.created_by) !== String(auth.staff_id)) {
                  throw new HttpError(403, '3103', 'Doctor permission required for this template');
                }
                if (!resolvedVisitId) throw new HttpError(409, '4004', 'Medical record has no active visit for this doctor');
              }
              form = await repository.createRecordForm(client, {
                templateId: template.id,
                type: template.type,
                patientId: record.patient_id,
                recordId,
                visitId: template.type === 'BENH_AN' ? resolvedVisitId : null,
                responderId,
              });
            }
          } else {
            const drafts = await repository.findSingleDraftFormForRecord(client, recordId);
            if (drafts.length !== 1) throw new HttpError(400, '2001', 'Specify form_id or template_id');
            form = drafts[0];
            if (form.type === 'PHAN_LOAI') {
              throw new HttpError(400, '2003', 'PHAN_LOAI forms must be submitted through the classification workflow');
            }
          }

          if (form.type === 'BENH_AN' && !auth?.staff_id) {
            throw new HttpError(403, '3103', 'Only the examining doctor can modify a BENH_AN form');
          }
          if (form.visit_id != null) {
            if (!auth?.staff_id) throw new HttpError(403, '3103', 'Only the examining doctor can modify a visit form');
            const ownedVisit = await repository.lockDoctorVisit(client, recordId, String(form.visit_id), String(auth.staff_id));
            if (!ownedVisit) throw new HttpError(404, '4001', 'Visit not found for this doctor');
          }
          if (form.status !== 'DANG_TRA_LOI') throw new HttpError(409, '4009', 'Answer form already submitted');

          const resolvedAnswers = await repository.resolveAnswersQuestionCodes(client, form.template_id, answersMap);
          const savedCount = await repository.saveAnswers(client, form.id, resolvedAnswers);
          const answers = await repository.readAnswers(client, form.id);
          // `count` is the Sheet's field; `saved_count` is kept for existing clients.
          return { medical_record_id: recordId, form_id: form.id, count: savedCount, saved_count: savedCount, answers };
        });
      } catch (error) {
        throw mapDbError(error, { lockCode: '4009' });
      }
    },

    async submitRecordForm(auth, rawRecordId, rawFormId) {
      const recordId = bigintId(rawRecordId);
      const formId = bigintId(rawFormId);
      try {
        return await withTransaction(db(), async (client) => {
          await setActorContext(client, auth);
          const record = await repository.findRecord(client, recordId, true);
          if (!record) throw new HttpError(404, '4001', 'Medical record not found');
          const isOwner = Boolean(auth?.patient_id && String(auth.patient_id) === String(record.patient_id));
          const mine = auth?.staff_id ? await repository.isAssignedDoctor(client, recordId, String(auth.staff_id)) : false;
          if (!isOwner && !mine) {
            throw auth?.staff_id
              ? new HttpError(403, '3105', 'Doctor not assigned to this record')
              : new HttpError(403, '3106', "Cannot access another user's data");
          }
          if (record.status === 'completed') throw new HttpError(409, '4003', 'Medical record already completed');
          if (record.status === 'cancelled') throw new HttpError(409, '4009', 'Medical record is cancelled');
          const form = await repository.findRecordFormById(client, formId, recordId);
          if (!form) throw new HttpError(404, '4001', 'Answer form not found on this medical record');
          if (form.type === 'PHAN_LOAI') {
            throw new HttpError(409, '4009', 'PHAN_LOAI forms must be confirmed through the classification workflow');
          }
          if (form.type === 'BENH_AN' && !auth?.staff_id) {
            throw new HttpError(403, '3103', 'Only the examining doctor can submit a BENH_AN form');
          }
          if (form.visit_id != null) {
            if (!auth?.staff_id) throw new HttpError(403, '3103', 'Only the examining doctor can submit a visit form');
            const ownedVisit = await repository.lockDoctorVisit(client, recordId, String(form.visit_id), String(auth.staff_id));
            if (!ownedVisit) throw new HttpError(404, '4001', 'Visit not found for this doctor');
          }
          if (form.status !== 'DANG_TRA_LOI') throw new HttpError(409, '4009', 'Answer form already submitted');
          await repository.submitForm(client, formId);
          return { medical_record_id: recordId, form_id: formId, status: 'DA_NOP' };
        });
      } catch (error) {
        throw mapDbError(error, { lockCode: '4009' });
      }
    },
  };
}

module.exports = { createFormsService };
