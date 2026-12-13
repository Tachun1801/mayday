// Slide 9 (lesion tracking) adapter. Layers: controller -> service -> repository. Not accepted (see doc/slide-gaps.md): context_tags, context_other,
// local_auas, annotated_url. Reads use records.read, writes lesions.write (same keys as the legacy lesion routes, which stay unchanged).
const { Router } = require('express');
const { createSheetLesionService } = require('./sheet-lesions.service');
const { createSheetLesionControllers } = require('./sheet-lesions.controller');

function createSheetLesionRouters({ pool, authenticate, authorize }) {
  const controller = createSheetLesionControllers(createSheetLesionService(pool));
  const make = () => { const router = Router(); router.use(authenticate); return router; };

  const episodes = make();
  episodes.post('/', authorize('lesions.write'), controller.episodes.create);
  episodes.get('/my', authorize('records.read'), controller.episodes.mine);
  episodes.get('/record/:medical_record_id', authorize('records.read'), controller.episodes.byRecord);
  episodes.get('/:id', authorize('records.read'), controller.episodes.get);
  episodes.patch('/:id', authorize('lesions.write'), controller.episodes.update);
  episodes.delete('/:id', authorize('lesions.write'), controller.episodes.remove);

  const locations = make();
  locations.post('/', authorize('lesions.write'), controller.locations.create);
  locations.get('/episode/:episode_id', authorize('records.read'), controller.locations.byEpisode);
  locations.patch('/:id', authorize('lesions.write'), controller.locations.update);
  locations.delete('/:id', authorize('lesions.write'), controller.locations.remove);

  const photos = make();
  photos.post('/', authorize('lesions.write'), controller.photos.create);
  photos.get('/location/:location_id', authorize('records.read'), controller.photos.byLocation);
  photos.patch('/:id/milestone', authorize('lesions.write'), controller.photos.update);
  photos.delete('/:id', authorize('lesions.write'), controller.photos.remove);
  return { episodes, locations, photos };
}

module.exports = { createSheetLesionRouters };
