// Slide 8 (media) adapter: POST /image-attachments/upload, POST /image-attachments/upload-multiple, GET /image-attachments/view/:id, GET /image-attachments/user/:user_id, DELETE /image-attachments/:id.
// Not built: ansimg01/03/04 (no answer tables). Refuses question_id, category, description and non-image media_type. See doc/slide-gaps.md.
const { Router } = require('express');
const { createSheetMediaService } = require('./sheet-media.service');
const { createSheetMediaController } = require('./sheet-media.controller');
const { createCapacity } = require('./capacity');
const { upload, uploadMultiple } = require('./sheet-media.upload');

function createSheetMediaRouter({ pool, mediaStorage, authenticate, authorize, capacity = createCapacity() }) {
  const controller = createSheetMediaController(createSheetMediaService(pool, mediaStorage), capacity);
  const router = Router();
  router.use(authenticate);
  router.post('/upload', authorize('media.write'), capacity.middleware, upload, controller.upload);
  router.post('/upload-multiple', authorize('media.write'), capacity.batchMiddleware ?? capacity.middleware, uploadMultiple, controller.uploadMultiple);
  router.get('/view/:id', authorize('media.read'), capacity.readMiddleware ?? capacity.middleware, controller.view);
  router.get('/user/:user_id', authorize('media.read'), controller.listForUser);
  router.delete('/:id', authorize('media.write'), controller.remove);
  return router;
}

module.exports = { createSheetMediaRouter };
