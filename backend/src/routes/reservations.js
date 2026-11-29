import express from 'express';
import { z } from 'zod';

import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export function createReservationsRouter({ reservationService }) {
  const router = express.Router();
  router.use(authenticate);
  router.post('/', asyncHandler(async (req, res) => {
    const input = z.object({
      node_key: z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']),
      location_id: z.coerce.number().int().positive(),
      slot_id: z.coerce.number().int().positive(),
      vehicle_id: z.coerce.number().int().positive().nullable().optional(),
      start_time: z.string(),
      end_time: z.string(),
    }).parse(req.body);
    const reservation = await reservationService.create({
      nodeKey: input.node_key,
      locationId: input.location_id,
      slotId: input.slot_id,
      userId: req.user.id,
      vehicleId: input.vehicle_id ?? null,
      startTime: input.start_time,
      endTime: input.end_time,
    });
    return res.status(201).json({ reservation });
  }));
  router.get('/', asyncHandler(async (req, res) => {
    return res.json(await reservationService.listForUser(req.user.id));
  }));
  router.get('/:nodeKey/code/:reservationCode', asyncHandler(async (req, res) => {
    const reservation = await reservationService.getByCode(
      req.params.nodeKey,
      req.params.reservationCode,
      req.user.id,
      req.user.role === 'ADMIN',
    );
    return res.json({ reservation });
  }));
  router.get('/:nodeKey/:reservationId', asyncHandler(async (req, res) => {
    const reservation = await reservationService.getById(
      req.params.nodeKey,
      req.params.reservationId,
      req.user.id,
      req.user.role === 'ADMIN',
    );
    return res.json({ reservation });
  }));
  router.delete('/:nodeKey/:reservationId/history', asyncHandler(async (req, res) => {
    const result = await reservationService.removeFromHistory(
      req.params.nodeKey,
      req.params.reservationId,
      req.user.id,
    );
    return res.json(result);
  }));
  router.delete('/:nodeKey/:reservationId', asyncHandler(async (req, res) => {
    const result = await reservationService.cancel(
      req.params.nodeKey,
      req.params.reservationId,
      req.user.id,
      req.user.role === 'ADMIN',
    );
    return res.json(result);
  }));
  return router;
}

export default createReservationsRouter;
