import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { authenticate, createToken } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export function createAuthRouter({ pools }) {
  const router = express.Router();
  router.post('/register', asyncHandler(async (req, res) => {
    const input = z.object({
      email: z.string().email().max(255),
      password: z.string().min(8).max(72),
      name: z.string().trim().min(2).max(120).optional(),
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().max(30).nullable().optional(),
    }).refine((value) => value.name || value.fullName, {
      message: 'name is required',
      path: ['name'],
    }).parse(req.body);
    const name = input.name ?? input.fullName;
    const email = input.email.trim().toLowerCase();
    const [existing] = await pools.MALL.execute('SELECT user_id FROM users WHERE email = ?', [email]);
    if (existing.length) return res.status(409).json({ error: 'An account with this email already exists' });
    const passwordHash = await bcrypt.hash(input.password, 12);
    const [result] = await pools.MALL.execute(
      'INSERT INTO users (name, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?)',
      [name, email, passwordHash, input.phone ?? null, 'PUBLIC'],
    );
    const user = { id: result.insertId, name, fullName: name, email, phone: input.phone ?? null, role: 'PUBLIC' };
    return res.status(201).json({ user, token: createToken(user) });
  }));

  router.post('/login', asyncHandler(async (req, res) => {
    const input = z.object({
      email: z.string().email().max(255),
      password: z.string().min(1).max(72),
    }).parse(req.body);
    const email = input.email.trim().toLowerCase();
    const [rows] = await pools.MALL.execute(
      'SELECT user_id, name, email, phone, password_hash, role FROM users WHERE email = ?',
      [email],
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(input.password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const safeUser = {
      id: user.user_id,
      name: user.name,
      fullName: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    };
    return res.json({ user: safeUser, token: createToken(safeUser) });
  }));

  router.get('/me', authenticate, asyncHandler(async (req, res) => {
    const [rows] = await pools.MALL.execute(
      'SELECT user_id, name, email, phone, role FROM users WHERE user_id = ?',
      [req.user.id],
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    return res.json({ user: { ...rows[0], id: rows[0].user_id, fullName: rows[0].name } });
  }));
  return router;
}

export default createAuthRouter;
