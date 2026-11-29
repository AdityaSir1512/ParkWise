import express from 'express';
import { z } from 'zod';

import { poolForNode } from '../config/distributedDb.js';
import { asyncHandler } from '../utils/errors.js';

export function createRatesRouter({ pools, pricingEngine }) {
  const router = express.Router();
  router.get('/', asyncHandler(async (req, res) => {
    const input = z.object({
      node_key: z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']),
      location_id: z.coerce.number().int().positive(),
      vehicle_type: z.enum(['BIKE', 'CAR', 'EV', 'PREMIUM']).optional(),
      day_type: z.enum(['WEEKDAY', 'WEEKEND', 'ALL']).optional(),
    }).parse(req.query);
    const pool = poolForNode(pools, input.node_key);
    const filters = ['location_id = ?'];
    const values = [input.location_id];
    if (input.vehicle_type) {
      filters.push('vehicle_type = ?');
      values.push(input.vehicle_type);
    }
    if (input.day_type) {
      filters.push('day_type = ?');
      values.push(input.day_type);
    }
    const [rates] = await pool.execute(
      `SELECT rate_id, location_id, vehicle_type, parking_type, price_per_hour,
              start_time, end_time, day_type
       FROM parking_rates WHERE ${filters.join(' AND ')}
       ORDER BY vehicle_type, parking_type, day_type, start_time`,
      values,
    );
    return res.json({ node_key: input.node_key, rates });
  }));
  router.post('/estimate', asyncHandler(async (req, res) => {
    const input = z.object({
      node_key: z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']),
      location_id: z.coerce.number().int().positive(),
      vehicle_type: z.enum(['BIKE', 'CAR', 'EV', 'PREMIUM']),
      start_time: z.string(),
      duration_hours: z.coerce.number().positive(),
      parking_type: z.string().max(40).optional(),
    }).parse(req.body);
    const pool = poolForNode(pools, input.node_key);
    const quote = await pricingEngine.quote({
      pool,
      locationId: input.location_id,
      vehicleType: input.vehicle_type,
      startTime: input.start_time,
      durationHours: input.duration_hours,
      parkingType: input.parking_type,
    });
    return res.json(quote);
  }));
  return router;
}

export default createRatesRouter;
