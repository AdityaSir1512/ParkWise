import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { NODE_KEYS, poolForNode } from '../config/distributedDb.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/errors.js';

const resources = Object.freeze({
  locations: { table: 'locations', id: 'location_id', fields: ['name', 'type', 'address', 'city', 'capacity'] },
  areas: { table: 'parking_areas', id: 'area_id', fields: ['location_id', 'area_name', 'floor', 'capacity'] },
  slots: { table: 'parking_slots', id: 'slot_id', fields: ['area_id', 'slot_number', 'vehicle_type', 'status'] },
  rates: {
    table: 'parking_rates',
    id: 'rate_id',
    fields: ['location_id', 'vehicle_type', 'parking_type', 'price_per_hour', 'start_time', 'end_time', 'day_type'],
  },
});

const entitySchemas = Object.freeze({
  locations: z.object({
    name: z.string().trim().min(1).max(160),
    type: z.string().trim().min(1).max(50),
    address: z.string().trim().min(1).max(255),
    city: z.string().trim().min(1).max(100),
    capacity: z.coerce.number().int().positive(),
  }),
  areas: z.object({
    location_id: z.coerce.number().int().positive(),
    area_name: z.string().trim().min(1).max(120),
    floor: z.coerce.number().int(),
    capacity: z.coerce.number().int().positive(),
  }),
  slots: z.object({
    area_id: z.coerce.number().int().positive(),
    slot_number: z.string().trim().min(1).max(30),
    vehicle_type: z.enum(['BIKE', 'CAR', 'EV', 'PREMIUM']),
    status: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE']).optional(),
  }),
  rates: z.object({
    location_id: z.coerce.number().int().positive(),
    vehicle_type: z.enum(['BIKE', 'CAR', 'EV', 'PREMIUM']),
    parking_type: z.string().trim().min(1).max(40),
    price_per_hour: z.coerce.number().positive(),
    start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/),
    end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/),
    day_type: z.enum(['WEEKDAY', 'WEEKEND', 'ALL']),
  }),
});

function nodeStatusKey(nodeKey) {
  return nodeKey.toLowerCase();
}

function pickFields(input, fields) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'Request body must be an object');
  }
  return Object.fromEntries(fields.filter((field) => Object.hasOwn(input, field)).map((field) => [field, input[field]]));
}

function getDefinition(resource) {
  return Object.hasOwn(resources, resource) ? resources[resource] : undefined;
}

export function createAdminRouter({ pools, distributedQueryService, reservationService }) {
  const router = express.Router();
  router.use(authenticate, requireRole('ADMIN'));

  router.get('/kpis', asyncHandler(async (_req, res) => {
    return res.json(await distributedQueryService.getGlobalMetrics());
  }));
  router.get('/nodes', asyncHandler(async (_req, res) => {
    return res.json({ nodeStatus: await distributedQueryService.getNodeHealth() });
  }));

  router.get('/users/:id', asyncHandler(async (req, res) => {
    const userId = z.coerce.number().int().positive().parse(req.params.id);
    const [users] = await pools.MALL.execute(
      'SELECT user_id, name, email, phone, role, created_at FROM users WHERE user_id = ?',
      [userId],
    );
    if (!users.length) throw new HttpError(404, 'User not found');
    const [vehicles] = await pools.MALL.execute(
      'SELECT vehicle_id, vehicle_number, vehicle_type, created_at FROM vehicles WHERE user_id = ? ORDER BY vehicle_id',
      [userId],
    );
    return res.json({ user: { ...users[0], vehicles } });
  }));

  router.get('/:resource', asyncHandler(async (req, res) => {
    const { resource } = req.params;
    if (resource === 'reservations') {
      const nodeKey = req.query.node_key ? String(req.query.node_key).toUpperCase() : undefined;
      if (nodeKey && !NODE_KEYS.includes(nodeKey)) throw new HttpError(400, 'Invalid node_key');
      return res.json(await reservationService.listAll(nodeKey));
    }
    if (resource === 'users') {
      const [users] = await pools.MALL.execute(
        'SELECT user_id, name, email, phone, role, created_at FROM users ORDER BY user_id LIMIT 1000',
      );
      return res.json({ users });
    }
    const definition = getDefinition(resource);
    if (!definition) throw new HttpError(404, 'Admin resource not found');
    const requestedNode = req.query.node_key;
    if (requestedNode) {
      const nodeKey = String(requestedNode).toUpperCase();
      const pool = poolForNode(pools, nodeKey);
      const [rows] = await pool.query(`SELECT * FROM ${definition.table} ORDER BY ${definition.id} LIMIT 1000`);
      return res.json({ node_key: nodeKey, records: rows.map((row) => ({ ...row, node_key: nodeKey })) });
    }
    const settled = await Promise.allSettled(NODE_KEYS.map(async (nodeKey) => {
      const [rows] = await pools[nodeKey].query(
        `SELECT * FROM ${definition.table} ORDER BY ${definition.id} LIMIT 1000`,
      );
      return rows.map((row) => ({ ...row, node_key: nodeKey }));
    }));
    const records = [];
    const nodeStatus = {};
    settled.forEach((result, index) => {
      const key = NODE_KEYS[index];
      nodeStatus[nodeStatusKey(key)] = result.status === 'fulfilled' ? 'ONLINE' : 'OFFLINE';
      if (result.status === 'fulfilled') records.push(...result.value);
    });
    return res.json({ status: Object.values(nodeStatus).every((value) => value === 'ONLINE') ? 'SUCCESS' : 'PARTIAL', records, nodeStatus });
  }));

  router.get('/:resource/:id', asyncHandler(async (req, res) => {
    const { resource, id } = req.params;
    if (resource === 'reservations') {
      if (!req.query.node_key) throw new HttpError(400, 'node_key is required');
      const reservation = await reservationService.getById(req.query.node_key, id, req.user.id, true);
      return res.json({ reservation });
    }
    if (resource === 'users') {
      const [rows] = await pools.MALL.execute(
        'SELECT user_id, name, email, phone, role, created_at FROM users WHERE user_id = ?',
        [id],
      );
      if (!rows.length) throw new HttpError(404, 'User not found');
      return res.json({ user: rows[0] });
    }
    const definition = getDefinition(resource);
    if (!definition) throw new HttpError(404, 'Admin resource not found');
    if (!req.query.node_key) throw new HttpError(400, 'node_key is required for facility resources');
    const pool = poolForNode(pools, req.query.node_key);
    const [rows] = await pool.execute(`SELECT * FROM ${definition.table} WHERE ${definition.id} = ?`, [id]);
    if (!rows.length) throw new HttpError(404, 'Record not found');
    return res.json({ record: { ...rows[0], node_key: String(req.query.node_key).toUpperCase() } });
  }));

  router.post('/:resource', asyncHandler(async (req, res) => {
    const { resource } = req.params;
    const body = req.body;
    if (resource === 'reservations') {
      const input = z.object({
        node_key: z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']),
        location_id: z.coerce.number().int().positive(),
        slot_id: z.coerce.number().int().positive(),
        user_id: z.coerce.number().int().positive(),
        vehicle_id: z.coerce.number().int().positive().nullable().optional(),
        start_time: z.string(),
        end_time: z.string(),
      }).parse(req.body);
      const reservation = await reservationService.create({
        nodeKey: input.node_key,
        locationId: input.location_id,
        slotId: input.slot_id,
        userId: input.user_id,
        vehicleId: input.vehicle_id ?? null,
        startTime: input.start_time,
        endTime: input.end_time,
      });
      return res.status(201).json({ reservation });
    }
    if (resource === 'users') {
      const input = z.object({
        name: z.string().trim().min(2).max(120),
        email: z.string().email().max(255),
        password: z.string().min(8).max(72),
        phone: z.string().max(30).nullable().optional(),
        role: z.enum(['PUBLIC', 'ADMIN']).default('PUBLIC'),
      }).parse(req.body);
      const passwordHash = await bcrypt.hash(input.password, 12);
      const [result] = await pools.MALL.execute(
        'INSERT INTO users (name, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?)',
        [input.name, input.email.trim().toLowerCase(), passwordHash, input.phone ?? null, input.role],
      );
      return res.status(201).json({ user: { user_id: result.insertId, name: input.name, email: input.email.trim().toLowerCase(), phone: input.phone ?? null, role: input.role } });
    }
    const definition = getDefinition(resource);
    if (!definition) throw new HttpError(404, 'Admin resource not found');
    const nodeKey = z.enum(['MALL', 'HOSPITAL', 'UNIVERSITY']).parse(body?.node_key);
    const pool = poolForNode(pools, nodeKey);
    const input = entitySchemas[resource].parse(pickFields(body, definition.fields));
    if (resource === 'locations') input.node_key = nodeKey;
    if (!Object.keys(input).length) throw new HttpError(400, 'No writable fields were supplied');
    const fields = Object.keys(input);
    const [result] = await pool.execute(
      `INSERT INTO ${definition.table} (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
      fields.map((field) => input[field]),
    );
    return res.status(201).json({ node_key: nodeKey, [resource.slice(0, -1)]: { [definition.id]: result.insertId, ...input } });
  }));

  router.patch('/:resource/:id', asyncHandler(async (req, res) => {
    const { resource, id } = req.params;
    const body = req.body;
    if (resource === 'reservations') {
      if (!req.query.node_key) throw new HttpError(400, 'node_key is required');
      const { status } = z.object({ status: z.enum(['CANCELLED', 'COMPLETED']) }).parse(body);
      return res.json(await reservationService.updateStatus(req.query.node_key, id, status));
    }
    if (resource === 'users') {
      const schema = z.object({
        name: z.string().trim().min(2).max(120).optional(),
        email: z.string().email().max(255).optional(),
        password: z.string().min(8).max(72).optional(),
        phone: z.string().max(30).nullable().optional(),
        role: z.enum(['PUBLIC', 'ADMIN']).optional(),
      });
      const input = schema.parse(body);
      const updates = [];
      const values = [];
      for (const field of ['name', 'email', 'phone', 'role']) {
        if (input[field] !== undefined) {
          updates.push(`${field} = ?`);
          values.push(field === 'email' ? input[field].trim().toLowerCase() : input[field]);
        }
      }
      if (input.password) {
        updates.push('password_hash = ?');
        values.push(await bcrypt.hash(input.password, 12));
      }
      if (!updates.length) throw new HttpError(400, 'No writable user fields were supplied');
      values.push(id);
      const [result] = await pools.MALL.execute(`UPDATE users SET ${updates.join(', ')} WHERE user_id = ?`, values);
      if (!result.affectedRows) {
        const [rows] = await pools.MALL.execute('SELECT 1 FROM users WHERE user_id = ?', [id]);
        if (!rows.length) throw new HttpError(404, 'User not found');
      }
      return res.json({ user_id: Number(id), updated: true });
    }
    const definition = getDefinition(resource);
    if (!definition) throw new HttpError(404, 'Admin resource not found');
    if (!req.query.node_key) throw new HttpError(400, 'node_key is required for facility resources');
    const input = entitySchemas[resource].partial().parse(pickFields(body, definition.fields));
    if (!Object.keys(input).length) throw new HttpError(400, 'No writable fields were supplied');
    const fields = Object.keys(input);
    const pool = poolForNode(pools, req.query.node_key);
    const [result] = await pool.execute(
      `UPDATE ${definition.table} SET ${fields.map((field) => `${field} = ?`).join(', ')} WHERE ${definition.id} = ?`,
      [...fields.map((field) => input[field]), id],
    );
    if (!result.affectedRows) {
      const [rows] = await pool.execute(`SELECT 1 FROM ${definition.table} WHERE ${definition.id} = ?`, [id]);
      if (!rows.length) throw new HttpError(404, 'Record not found');
    }
    return res.json({ node_key: String(req.query.node_key).toUpperCase(), id: Number(id), updated: true });
  }));

  router.delete('/:resource/:id', asyncHandler(async (req, res) => {
    const { resource, id } = req.params;
    if (resource === 'reservations') {
      if (!req.query.node_key) throw new HttpError(400, 'node_key is required');
      return res.json(await reservationService.cancel(req.query.node_key, id, req.user.id, true));
    }
    if (resource === 'users') {
      const [result] = await pools.MALL.execute('DELETE FROM users WHERE user_id = ?', [id]);
      if (!result.affectedRows) throw new HttpError(404, 'User not found');
      return res.status(204).send();
    }
    const definition = getDefinition(resource);
    if (!definition) throw new HttpError(404, 'Admin resource not found');
    if (!req.query.node_key) throw new HttpError(400, 'node_key is required for facility resources');
    const pool = poolForNode(pools, req.query.node_key);
    const [result] = await pool.execute(
      `DELETE FROM ${definition.table} WHERE ${definition.id} = ?`,
      [id],
    );
    if (!result.affectedRows) throw new HttpError(404, 'Record not found');
    return res.status(204).send();
  }));

  return router;
}

export default createAdminRouter;
