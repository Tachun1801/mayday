// HTTP layer for the slide-8 adapter.
const { attachmentShape, uploadedShape } = require('./sheet-media.mapper');
const { originalName } = require('./sheet-media.upload');

const ok = (res, data) => res.json({ code: '1000', message: 'OK', data });

function createSheetMediaController(service, capacity) {
  return {
    async upload(req, res) {
      const data = await capacity.hold(req, () => service.upload(req.auth, req.body ?? {}, req.file, originalName(req.file?.originalname)));
      res.status(201).json({ code: '1000', message: 'OK', data: uploadedShape(data) });
    },
    async listForUser(req, res) { ok(res, (await service.listForUser(req.auth, req.params.user_id)).map(attachmentShape)); },
    async remove(req, res) { ok(res, await service.remove(req.auth, req.params.id)); },
  };
}

module.exports = { createSheetMediaController };
