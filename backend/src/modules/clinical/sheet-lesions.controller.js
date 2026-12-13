// HTTP layer for the slide-9 adapter. POST answers 201 with the Sheet's detailed code 1000.
const { episodeShape, episodeListShape, locationShape, photoShape, photoWithFileShape } = require('./sheet-lesions.mapper');

const ok = (res, data, status = 200) => res.status(status).json({ code: '1000', message: 'OK', data });

function createSheetLesionControllers(service) {
  const { episodes, locations, photos } = service;
  return {
    episodes: {
      async create(req, res) { ok(res, episodeShape(await episodes.create(req.auth, req.body)), 201); },
      async mine(req, res) { ok(res, (await episodes.listMine(req.auth, req.query)).map(episodeListShape)); },
      async byRecord(req, res) { ok(res, (await episodes.listByRecord(req.auth, req.params.medical_record_id)).map(episodeListShape)); },
      async get(req, res) { ok(res, episodeShape(await episodes.get(req.auth, req.params.id))); },
      async update(req, res) { ok(res, episodeShape(await episodes.update(req.auth, req.params.id, req.body))); },
      async remove(req, res) { ok(res, await episodes.remove(req.auth, req.params.id)); },
    },
    locations: {
      async create(req, res) { ok(res, locationShape(await locations.create(req.auth, req.body)), 201); },
      async byEpisode(req, res) { ok(res, (await locations.listByEpisode(req.auth, req.params.episode_id)).map(locationShape)); },
      async update(req, res) { ok(res, locationShape(await locations.update(req.auth, req.params.id, req.body))); },
      async remove(req, res) { ok(res, await locations.remove(req.auth, req.params.id)); },
    },
    photos: {
      async create(req, res) { ok(res, photoShape(await photos.create(req.auth, req.body)), 201); },
      async byLocation(req, res) { ok(res, (await photos.listByLocation(req.auth, req.params.location_id)).map(photoWithFileShape)); },
      async update(req, res) { ok(res, photoShape(await photos.update(req.auth, req.params.id, req.body))); },
      async remove(req, res) { ok(res, await photos.remove(req.auth, req.params.id)); },
    },
  };
}

module.exports = { createSheetLesionControllers };
