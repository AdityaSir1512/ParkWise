import express from 'express';

import { authenticate, requireRole } from '../middleware/auth.js';
import { poolForNode } from '../config/distributedDb.js';
import { parseDateTime } from '../utils/dateTime.js';
import { asyncHandler, HttpError } from '../utils/errors.js';

const buckets = Object.freeze({
  hourly: "DATE_FORMAT(h.`timestamp`, '%Y-%m-%d %H:00:00')",
  daily: "DATE_FORMAT(h.`timestamp`, '%Y-%m-%d')",
  weekly: 'YEARWEEK(h.`timestamp`, 1)',
});

function dateFilters(query, column) {
  const clauses = [];
  const values = [];
  const from = query.from ? parseDateTime(String(query.from)) : null;
  const to = query.to ? parseDateTime(String(query.to)) : null;
  if (from && to && from.wallClockMs > to.wallClockMs) {
    throw new HttpError(400, 'from must be earlier than or equal to to');
  }
  if (from) {
    clauses.push(`${column} >= ?`);
    values.push(from.sqlValue);
  }
  if (to) {
    clauses.push(`${column} <= ?`);
    values.push(to.sqlValue);
  }
  return { clauses, values };
}

export function createAnalyticsRouter({ distributedQueryService, pools }) {
  const router = express.Router();
  router.use(authenticate, requireRole('ADMIN'));
  router.get('/', asyncHandler(async (_req, res) => {
    return res.json(await distributedQueryService.getGlobalMetrics());
  }));
  router.get('/nodes', asyncHandler(async (_req, res) => {
    const nodeStatus = await distributedQueryService.getNodeHealth();
    return res.json({ nodeStatus });
  }));
  router.get('/occupancy', asyncHandler(async (req, res) => {
    const nodeKey = req.query.node_key;
    const locationId = req.query.location_id;
    if (!nodeKey || !locationId) return res.status(400).json({ error: 'node_key and location_id are required' });
    const interval = String(req.query.interval ?? 'hourly').toLowerCase();
    if (!buckets[interval]) return res.status(400).json({ error: 'interval must be hourly, daily, or weekly' });
    const pool = poolForNode(pools, nodeKey);
    const range = dateFilters(req.query, 'h.`timestamp`');
    const where = ['h.location_id = ?', ...range.clauses].join(' AND ');
    const [rows] = await pool.execute(
      `SELECT ${buckets[interval]} AS period,
              SUM(total_slots) AS total_slots,
              SUM(occupied_slots) AS occupied_slots,
              SUM(available_slots) AS available_slots
       FROM parking_history h
       WHERE ${where}
       GROUP BY period ORDER BY period DESC LIMIT 500`,
      [locationId, ...range.values],
    );
    return res.json({ node_key: String(nodeKey).toUpperCase(), interval, occupancy: rows });
  }));
  router.get('/revenue', asyncHandler(async (req, res) => {
    const nodeKey = req.query.node_key;
    if (!nodeKey) return res.status(400).json({ error: 'node_key is required' });
    const pool = poolForNode(pools, nodeKey);
    const locationId = req.query.location_id;
    const params = [];
    const filters = ["r.status = 'COMPLETED'"];
    if (locationId) {
      filters.push('l.location_id = ?');
      params.push(locationId);
    }
    const range = dateFilters(req.query, 'r.start_time');
    filters.push(...range.clauses);
    params.push(...range.values);
    const [rows] = await pool.execute(
      `SELECT DATE(r.start_time) AS date, SUM(r.total_cost) AS revenue, COUNT(*) AS completed_reservations
       FROM reservations r
       JOIN parking_slots s ON s.slot_id = r.slot_id
       JOIN parking_areas a ON a.area_id = s.area_id
       JOIN locations l ON l.location_id = a.location_id
       WHERE ${filters.join(' AND ')}
       GROUP BY DATE(r.start_time) ORDER BY date DESC LIMIT 500`,
      params,
    );
    return res.json({ node_key: String(nodeKey).toUpperCase(), revenue: rows });
  }));
  return router;
}

export default createAnalyticsRouter;
