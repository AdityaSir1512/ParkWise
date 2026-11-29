import express from 'express';
import { z } from 'zod';

import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export function createUsersRouter({ pools }) {
  const router = express.Router();
  router.use(authenticate);
  router.get('/profile', asyncHandler(async (req, res) => {
    const [rows] = await pools.MALL.execute(
      'SELECT user_id, name, email, phone, role, created_at FROM users WHERE user_id = ?',
      [req.user.id],
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    return res.json({ user: { ...rows[0], id: rows[0].user_id, fullName: rows[0].name } });
  }));
  router.patch('/profile', asyncHandler(async (req, res) => {
    const input = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().max(30).nullable().optional(),
    }).refine((value) => value.name !== undefined || value.fullName !== undefined || value.phone !== undefined, {
      message: 'At least one profile field is required',
    }).parse(req.body);
    const name = input.name ?? input.fullName;
    const updates = [];
    const values = [];
    if (name !== undefined) { updates.push('name = ?'); values.push(name); }
    if (input.phone !== undefined) { updates.push('phone = ?'); values.push(input.phone); }
    values.push(req.user.id);
    await pools.MALL.execute(`UPDATE users SET ${updates.join(', ')} WHERE user_id = ?`, values);
    const [rows] = await pools.MALL.execute(
      'SELECT user_id, name, email, phone, role FROM users WHERE user_id = ?',
      [req.user.id],
    );
    return res.json({ user: { ...rows[0], id: rows[0].user_id, fullName: rows[0].name } });
  }));
  return router;
}

export default createUsersRouter;
