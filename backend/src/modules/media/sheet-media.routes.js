// Slide 8 (media) adapter: POST /image-attachments/upload (multipart), GET /image-attachments/user/:user_id, DELETE /image-attachments/:id. Layers: controller -> service -> repository.
// Not built: ansimg01/03/04 (no answer tables). img01 refuses question_id, category, description and non-image media_type. See doc/slide-gaps.md.
// Never configure real Cloudinary credentials for the private DB: its tepdinhkem rows are copies pointing at the shared environment's assets.
const { Router } = require('express');
const { createSheetMediaService } = require('./sheet-media.service');
const { createSheetMediaController } = require('./sheet-media.controller');
const { createCapacity } = require('./capacity');
const { upload } = require('./sheet-media.upload');

function createSheetMediaRouter({ pool, mediaStorage, authenticate, authorize, capacity = createCapacity() }) {
  const controller = createSheetMediaController(createSheetMediaService(pool, mediaStorage), capacity);
  const router = Router();
  router.use(authenticate);
  router.post('/upload', authorize('media.write'), capacity.middleware, upload, controller.upload);
  router.get('/user/:user_id', authorize('media.read'), controller.listForUser);
  router.delete('/:id', authorize('media.write'), controller.remove);
  return router;
}

module.exports = { createSheetMediaRouter };
