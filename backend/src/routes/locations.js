import express from 'express';
import { z } from 'zod';

import { asyncHandler } from '../utils/errors.js';

export function createLocationsRouter({ distributedQueryService, digitalTwinService }) {
  const router = express.Router();
  router.get('/', asyncHandler(async (req, res) => {
    const filters = z.object({
      search: z.string().trim().max(120).optional(),
      city: z.string().trim().max(100).optional(),
      type: z.string().trim().max(50).optional(),
    }).parse(req.query);
    return res.json(await distributedQueryService.listLocations(filters));
  }));
  router.get('/:nodeKey/:locationId', asyncHandler(async (req, res) => {
    return res.json(await digitalTwinService.getLocationTree(req.params.nodeKey, req.params.locationId));
  }));
  return router;
}

export default createLocationsRouter;
