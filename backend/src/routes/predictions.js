import express from 'express';
import { z } from 'zod';

import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export function createPredictionsRouter({ predictionService }) {
  const router = express.Router();
  router.get('/metrics', asyncHandler(async (_req, res) => {
    return res.json(await predictionService.getMetrics());
  }));
  router.post('/', authenticate, asyncHandler(async (req, res) => {
    const input = z.object({
      node_key: z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']),
      location_id: z.coerce.number().int().positive(),
      current_occupancy: z.coerce.number().int().nonnegative(),
      target_timestamp: z.string(),
      lag_occupancy_pct: z.coerce.number().min(0).max(100).optional(),
    }).parse(req.body);
    const prediction = await predictionService.predict(input);
    return res.status(prediction.status === 'SUCCESS' ? 200 : 503).json(prediction);
  }));
  router.get('/:nodeKey/:locationId', authenticate, asyncHandler(async (req, res) => {
    const predictions = await predictionService.list(
      req.params.nodeKey,
      req.params.locationId,
      req.query.limit,
    );
    return res.json({ predictions });
  }));
  return router;
}

export default createPredictionsRouter;
