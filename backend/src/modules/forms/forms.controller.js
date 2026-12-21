const { toSheetClassifyQuestions } = require('./classify-questions.mapper');
const { toSheetAnswers } = require('./record-answers.mapper');
const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createFormsController(service) {
  return {
    async listTypes(_req, res) { ok(res, await service.listTypes()); },
    async listTemplates(req, res) { ok(res, await service.listTemplates(req.auth, req.query)); },
    async getTemplate(req, res) { ok(res, await service.getTemplate(req.auth, req.params.id)); },
    async createTemplate(req, res) { ok(res, await service.createTemplate(req.auth, req.body), 201); },
    async updateTemplate(req, res) { ok(res, await service.updateTemplate(req.auth, req.params.id, req.body)); },
    async updateVisibility(req, res) { ok(res, await service.updateVisibility(req.auth, req.params.id, req.body)); },
    async copyTemplate(req, res) { ok(res, await service.copyTemplate(req.auth, req.params.id, req.body), 201); },
    async publishTemplate(req, res) { ok(res, await service.publishTemplate(req.auth, req.params.template_id)); },
    async deleteTemplate(req, res) { ok(res, await service.deleteTemplate(req.auth, req.params.id)); },
    async createSection(req, res) { ok(res, await service.createSection(req.auth, req.params.template_id, req.body), 201); },
    async updateSection(req, res) { ok(res, await service.updateSection(req.auth, req.params.id, req.body)); },
    async deleteSection(req, res) { ok(res, await service.deleteSection(req.auth, req.params.id)); },
    async createQuestion(req, res) { ok(res, await service.createQuestion(req.auth, req.params.section_id, req.body), 201); },
    async updateQuestion(req, res) { ok(res, await service.updateQuestion(req.auth, req.params.id, req.body)); },
    async deleteQuestion(req, res) { ok(res, await service.deleteQuestion(req.auth, req.params.id)); },
    async classifyQuestions(_req, res) {
      const { data, meta } = toSheetClassifyQuestions(await service.getClassifyQuestions());
      res.json({ code: '1000', message: 'OK', data, meta });
    },
    async classify(req, res) { ok(res, await service.classifyRecord(req.auth, req.body)); },
    async confirmClassification(req, res) { ok(res, await service.confirmClassification(req.auth, req.params.id, req.body)); },
    async listClassifications(req, res) { ok(res, await service.listClassifications(req.auth, req.params.id)); },
    async getAnswers(req, res) {
      const { data, meta } = toSheetAnswers(await service.getRecordAnswers(req.auth, req.params.id));
      res.json({ code: '1000', message: 'OK', data, meta });
    },
    async putAnswers(req, res) { ok(res, await service.putRecordAnswers(req.auth, req.params.id, req.body)); },
    async submitForm(req, res) { ok(res, await service.submitRecordForm(req.auth, req.params.id, req.params.formId)); },
  };
}

module.exports = { createFormsController };
