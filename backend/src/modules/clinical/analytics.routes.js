const express = require('express');
const { createAnalyticsService } = require('./analytics.service');

function createAnalyticsRouter({ pool, authenticate, actionPermissions }) {
  const router = express.Router();
  const service = createAnalyticsService({ pool, actionPermissions });

  router.get('/analytics/overview', authenticate, async (req, res) => {
    const data = await service.overview(req.auth);
    res.json({ code: '1000', message: 'OK', data });
  });

  return router;
}

module.exports = { createAnalyticsRouter };
