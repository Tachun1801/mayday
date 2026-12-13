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
    async uploadMultiple(req, res) {
      const rows = await capacity.hold(req, () => service.uploadMultiple(req.auth, req.body ?? {}, req.files, originalName));
      const data = rows.map(uploadedShape);
      res.status(201).json({ code: '1000', message: 'OK', total: String(data.length), data });
    },
    async view(req, res) {
      const result = await capacity.hold(req, () => service.view(req.auth, req.params.id));
      res.set('Content-Type', result.mime);
      res.set('Cache-Control', 'private, no-store');
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Content-Security-Policy', "default-src 'none'; sandbox");
      res.set('Content-Disposition', 'inline');
      res.send(result.buffer);
    },
    async listForUser(req, res) { ok(res, (await service.listForUser(req.auth, req.params.user_id)).map(attachmentShape)); },
    async remove(req, res) { ok(res, await service.remove(req.auth, req.params.id)); },
  };
}

module.exports = { createSheetMediaController };
