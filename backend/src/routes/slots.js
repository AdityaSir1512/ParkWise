import express from 'express';
import { z } from 'zod';

import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export function createSlotsRouter({ digitalTwinService }) {
  const router = express.Router();
  router.get('/', asyncHandler(async (req, res) => {
    const input = z.object({
      node_key: z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']),
      location_id: z.coerce.number().int().positive().optional(),
      area_id: z.coerce.number().int().positive().optional(),
    }).parse(req.query);
    const slots = await digitalTwinService.listSlots(input.node_key, {
      locationId: input.location_id,
      areaId: input.area_id,
    });
    return res.json({ node_key: input.node_key, slots });
  }));
  router.patch('/:nodeKey/:slotId/status', authenticate, requireRole('ADMIN'), asyncHandler(async (req, res) => {
    const { status } = z.object({
      status: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE']),
    }).parse(req.body);
    return res.json(await digitalTwinService.updateSlotStatus(req.params.nodeKey, req.params.slotId, status));
  }));
  return router;
}

export default createSlotsRouter;
