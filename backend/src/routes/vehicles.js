import express from 'express';
import { z } from 'zod';

import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

const vehicleInput = z.object({
  vehicle_number: z.string().trim().min(1).max(30),
  vehicle_type: z.enum(['BIKE', 'CAR', 'EV', 'PREMIUM']),
});

export function createVehiclesRouter({ pools }) {
  const router = express.Router();
  router.use(authenticate);
  router.get('/', asyncHandler(async (req, res) => {
    const [rows] = await pools.MALL.execute(
      'SELECT vehicle_id, user_id, vehicle_number, vehicle_type, created_at FROM vehicles WHERE user_id = ? ORDER BY vehicle_id',
      [req.user.id],
    );
    return res.json({ vehicles: rows });
  }));
  router.get('/:vehicleId', asyncHandler(async (req, res) => {
    const [rows] = await pools.MALL.execute(
      'SELECT vehicle_id, user_id, vehicle_number, vehicle_type, created_at FROM vehicles WHERE vehicle_id = ? AND user_id = ?',
      [req.params.vehicleId, req.user.id],
    );
    if (!rows.length) return res.status(404).json({ error: 'Vehicle not found' });
    return res.json({ vehicle: rows[0] });
  }));
  router.post('/', asyncHandler(async (req, res) => {
    const input = vehicleInput.parse(req.body);
    const [result] = await pools.MALL.execute(
      'INSERT INTO vehicles (user_id, vehicle_number, vehicle_type) VALUES (?, ?, ?)',
      [req.user.id, input.vehicle_number, input.vehicle_type],
    );
    return res.status(201).json({
      vehicle: { vehicle_id: result.insertId, user_id: req.user.id, ...input },
    });
  }));
  router.patch('/:vehicleId', asyncHandler(async (req, res) => {
    const input = vehicleInput.partial().parse(req.body);
    if (!Object.keys(input).length) return res.status(400).json({ error: 'At least one vehicle field is required' });
    const fields = Object.keys(input);
    const assignments = fields.map((field) => `${field} = ?`).join(', ');
    const [result] = await pools.MALL.execute(
      `UPDATE vehicles SET ${assignments} WHERE vehicle_id = ? AND user_id = ?`,
      [...fields.map((field) => input[field]), req.params.vehicleId, req.user.id],
    );
    if (!result.affectedRows) {
      const [existing] = await pools.MALL.execute(
        'SELECT vehicle_id FROM vehicles WHERE vehicle_id = ? AND user_id = ?',
        [req.params.vehicleId, req.user.id],
      );
      if (!existing.length) return res.status(404).json({ error: 'Vehicle not found' });
    }
    const [rows] = await pools.MALL.execute(
      'SELECT vehicle_id, user_id, vehicle_number, vehicle_type, created_at FROM vehicles WHERE vehicle_id = ?',
      [req.params.vehicleId],
    );
    return res.json({ vehicle: rows[0] });
  }));
  router.delete('/:vehicleId', asyncHandler(async (req, res) => {
    const [result] = await pools.MALL.execute(
      'DELETE FROM vehicles WHERE vehicle_id = ? AND user_id = ?',
      [req.params.vehicleId, req.user.id],
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Vehicle not found' });
    return res.status(204).send();
  }));
  return router;
}

export default createVehiclesRouter;
