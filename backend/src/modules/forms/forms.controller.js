const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createFormsController(service) {
  return {
    async listTypes(_req, res) { ok(res, await service.listTypes()); },
    async listTemplates(req, res) { ok(res, await service.listTemplates(req.query)); },
    async getTemplate(req, res) { ok(res, await service.getTemplate(req.params.id)); },
    async createTemplate(req, res) { ok(res, await service.createTemplate(req.auth, req.body), 201); },
    async updateTemplate(req, res) { ok(res, await service.updateTemplate(req.params.id, req.body)); },
    async publishTemplate(req, res) { ok(res, await service.publishTemplate(req.params.template_id)); },
    async deleteTemplate(req, res) { ok(res, await service.deleteTemplate(req.params.id)); },
    async createSection(req, res) { ok(res, await service.createSection(req.params.template_id, req.body), 201); },
    async updateSection(req, res) { ok(res, await service.updateSection(req.params.id, req.body)); },
    async deleteSection(req, res) { ok(res, await service.deleteSection(req.params.id)); },
    async createQuestion(req, res) { ok(res, await service.createQuestion(req.params.section_id, req.body), 201); },
    async updateQuestion(req, res) { ok(res, await service.updateQuestion(req.params.id, req.body)); },
    async deleteQuestion(req, res) { ok(res, await service.deleteQuestion(req.params.id)); },
    async classifyQuestions(_req, res) { ok(res, await service.getClassifyQuestions()); },
    async getAnswers(req, res) { ok(res, await service.getRecordAnswers(req.auth, req.params.id)); },
    async putAnswers(req, res) { ok(res, await service.putRecordAnswers(req.auth, req.params.id, req.body)); },
  };
}

module.exports = { createFormsController };
