const { HttpError } = require('../../shared/errors');
const { withTransaction } = require('../../database/transaction');
const { createFormsRepository } = require('./forms.repository');
const {
  bigintId,
  listTemplatesFilter,
  createTemplateInput,
  updateTemplateInput,
  createSectionInput,
  updateSectionInput,
  createQuestionInput,
  updateQuestionInput,
  putAnswersInput,
} = require('./forms.validation');

function mapDbError(error, { dupCode = '2003', lockCode = '4105' } = {}) {
  if (error.code === '23505') return new HttpError(409, dupCode, 'Duplicate form resource');
  if (['23503', '23001'].includes(error.code)) return new HttpError(409, lockCode, 'Form resource is in use or references missing parent');
  if (error.code === 'P0001') {
    const msg = error.message || '';
    if (/NHAP|đã phát hành|đã nộp/i.test(msg)) return new HttpError(409, lockCode, 'Form resource cannot be modified in its current state');
    return new HttpError(400, '2003', 'Invalid form parameter');
  }
  if (['23514', '23502', '22001', '22P02', '22007', '22P05'].includes(error.code)) return new HttpError(400, '2003', 'Invalid form parameter value');
  if (['40001', '40P01'].includes(error.code)) return new HttpError(409, '2003', 'Conflicting form update');
  return error;
}

function createFormsService(pool) {
  const repository = createFormsRepository(pool);
  const db = () => { if (!pool) throw new HttpError(503, '9902', 'Database connection unavailable'); return pool; };

  return {
    async listTypes() {
      db();
      return { items: await repository.listTypes() };
    },

    async listTemplates(query) {
      db();
      const filter = listTemplatesFilter(query);
      return { items: await repository.listTemplates(filter) };
    },

    async getTemplate(rawId) {
      const id = bigintId(rawId);
      const tree = await repository.getTemplateTree(db(), id);
      if (!tree) throw new HttpError(404, '4101', 'Template not found');
      return tree;
    },

    async createTemplate(auth, body) {
      const input = createTemplateInput(body);
      const createdBy = String(auth.person_id || auth.staff_id);
      try {
        return await repository.createTemplate(db(), { ...input, createdBy });
      } catch (error) {
        if (error.code === '23503') throw new HttpError(400, '2003', 'Unknown template type');
        throw mapDbError(error, { dupCode: '4102' });
      }
    },

    async updateTemplate(rawId, body) {
      const id = bigintId(rawId);
      const changes = updateTemplateInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          if (existing.status !== 'NHAP') throw new HttpError(409, '4105', 'Published or retired template cannot be edited');
          return repository.updateTemplate(client, id, changes);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async publishTemplate(rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          if (existing.status !== 'NHAP') throw new HttpError(409, '4105', 'Template is not in NHAP status');
          await repository.publishTemplate(client, id);
          return repository.getTemplateTree(client, id);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async deleteTemplate(rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findTemplate(client, id, true);
          if (!existing) throw new HttpError(404, '4101', 'Template not found');
          if (existing.status !== 'NHAP') throw new HttpError(409, '4105', 'Active or retired template cannot be deleted');
          const deleted = await repository.deleteTemplate(client, id);
          if (!deleted) throw new HttpError(404, '4101', 'Template not found');
          return {};
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async createSection(rawTemplateId, body) {
      const templateId = bigintId(rawTemplateId);
      const input = createSectionInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          const template = await repository.findTemplate(client, templateId, true);
          if (!template) throw new HttpError(404, '4101', 'Template not found');
          if (template.status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot add sections to a published template');
          return repository.createSection(client, { templateId, ...input });
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async updateSection(rawId, body) {
      const id = bigintId(rawId);
      const changes = updateSectionInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findSection(client, id, true);
          if (!existing) throw new HttpError(404, '4103', 'Section not found');
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot edit section of a published template');
          return repository.updateSection(client, id, changes);
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async deleteSection(rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findSection(client, id, true);
          if (!existing) throw new HttpError(404, '4103', 'Section not found');
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot delete section of a published template');
          await repository.deleteSection(client, id);
          return {};
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    async createQuestion(rawSectionId, body) {
      const sectionId = bigintId(rawSectionId);
      const input = createQuestionInput(body);
      try {
        return await withTransaction(db(), async (client) => {
          const section = await repository.findSection(client, sectionId, true);
          if (!section) throw new HttpError(404, '4103', 'Section not found');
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

    async updateQuestion(rawId, body) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findQuestion(client, id, true);
          if (!existing) throw new HttpError(404, '4104', 'Question not found');
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot edit question of a published template');
          const { changes, options } = updateQuestionInput(body, existing.type);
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

    async deleteQuestion(rawId) {
      const id = bigintId(rawId);
      try {
        return await withTransaction(db(), async (client) => {
          const existing = await repository.findQuestion(client, id, true);
          if (!existing) throw new HttpError(404, '4104', 'Question not found');
          if (existing.template_status !== 'NHAP') throw new HttpError(409, '4105', 'Cannot delete question of a published template');
          await repository.deleteQuestion(client, id);
          return {};
        });
      } catch (error) {
        throw mapDbError(error);
      }
    },

    // ---- medrec01, medrec08, medrec10 ----
    async getClassifyQuestions() {
      db();
      const template = await repository.getClassifyQuestions();
      return template || { ma_mau: null, phan: [] };
    },

    async getRecordAnswers(auth, rawRecordId) {
      const recordId = bigintId(rawRecordId);
      const record = await repository.findRecord(db(), recordId);
      if (!record) throw new HttpError(404, '4001', 'Medical record not found');
      if (!auth?.staff_id && String(auth?.patient_id) !== String(record.patient_id)) {
        throw new HttpError(403, '3106', "Cannot access another user's data");
      }
      const forms = await repository.listRecordAnswers(recordId);
      return { medical_record_id: recordId, forms };
    },

    async putRecordAnswers(auth, rawRecordId, body) {
      const recordId = bigintId(rawRecordId);
      const { formId, templateId, answersMap } = putAnswersInput(body);
      const responderId = String(auth.person_id || auth.staff_id || auth.patient_id);
      try {
        return await withTransaction(db(), async (client) => {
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
            if (form.status !== 'DANG_TRA_LOI') throw new HttpError(409, '4009', 'Answer form already submitted');
          } else if (templateId) {
            form = await repository.findDraftFormForTemplate(client, recordId, templateId);
            if (!form) {
              const template = await repository.findTemplate(client, templateId);
              if (!template) throw new HttpError(404, '4101', 'Template not found');
              if (template.status !== 'DANG_DUNG') throw new HttpError(409, '4105', 'Template is not published');
              form = await repository.createRecordForm(client, {
                templateId: template.id,
                type: template.type,
                patientId: record.patient_id,
                recordId,
                responderId,
              });
            }
          } else {
            const drafts = await repository.findSingleDraftFormForRecord(client, recordId);
            if (drafts.length !== 1) throw new HttpError(400, '2001', 'Specify form_id or template_id');
            form = drafts[0];
          }

          const savedCount = await repository.saveAnswers(client, form.id, answersMap);
          const answers = await repository.readAnswers(client, form.id);
          return { medical_record_id: recordId, form_id: form.id, saved_count: savedCount, answers };
        });
      } catch (error) {
        throw mapDbError(error, { lockCode: '4009' });
      }
    },
  };
}

module.exports = { createFormsService };
