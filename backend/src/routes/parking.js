import express from 'express';

import { asyncHandler } from '../utils/errors.js';

export function createParkingRouter({ distributedQueryService, digitalTwinService }) {
  const router = express.Router();
  router.get('/overview', asyncHandler(async (_req, res) => {
    return res.json(await distributedQueryService.getGlobalMetrics());
  }));
  router.get('/:nodeKey/:locationId/twin', asyncHandler(async (req, res) => {
    return res.json(await digitalTwinService.getLocationTree(req.params.nodeKey, req.params.locationId));
  }));
  return router;
}

export default createParkingRouter;
