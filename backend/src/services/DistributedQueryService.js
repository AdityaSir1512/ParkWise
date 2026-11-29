import { NODE_KEYS } from '../config/distributedDb.js';
import { parseDateTime } from '../utils/dateTime.js';

const ZERO_METRICS = Object.freeze({
  total_capacity: 0,
  available: 0,
  occupied: 0,
  reserved: 0,
  revenue: 0,
  confirmed_reservations: 0,
});

const METRICS_QUERY = `
  SELECT
    (SELECT COUNT(*) FROM parking_slots) AS total_capacity,
    (SELECT COUNT(*) FROM parking_slots s
      WHERE s.status = 'AVAILABLE'
      AND NOT EXISTS (
        SELECT 1 FROM reservations r
        WHERE r.slot_id = s.slot_id AND r.status = 'CONFIRMED'
          AND r.start_time <= ? AND r.end_time > ?
      )
    ) AS available,
    (SELECT COUNT(*) FROM parking_slots WHERE status = 'OCCUPIED') AS occupied,
    (SELECT COUNT(*) FROM parking_slots s
      WHERE s.status = 'RESERVED'
      OR (EXISTS (
        SELECT 1 FROM reservations r
        WHERE r.slot_id = s.slot_id AND r.status = 'CONFIRMED'
          AND r.start_time <= ? AND r.end_time > ?
      )
      AND s.status NOT IN ('OCCUPIED', 'MAINTENANCE'))
    ) AS reserved,
    (SELECT COALESCE(SUM(total_cost), 0) FROM reservations WHERE status = 'COMPLETED') AS revenue,
    (SELECT COUNT(*) FROM reservations WHERE status = 'CONFIRMED') AS confirmed_reservations
`;

const asMetric = (value) => Number(value ?? 0);
const lowerKey = (nodeKey) => nodeKey.toLowerCase();

export class DistributedQueryService {
  constructor(poolMap, { queryTimeoutMs = 5000 } = {}) {
    this.pools = poolMap;
    this.queryTimeoutMs = queryTimeoutMs;
  }

  async _queryAll(query) {
    return Promise.allSettled(
      NODE_KEYS.map((nodeKey) => query(nodeKey, this.pools[nodeKey])),
    );
  }

  async getGlobalMetrics() {
    const now = parseDateTime(new Date().toISOString()).sqlValue;
    const settled = await this._queryAll(async (_nodeKey, pool) => {
      const [rows] = await pool.query({ sql: METRICS_QUERY, timeout: this.queryTimeoutMs }, [now, now, now, now]);
      return rows[0] ?? ZERO_METRICS;
    });

    const totals = { ...ZERO_METRICS };
    const nodes = {};
    const nodeStatus = {};
    settled.forEach((result, index) => {
      const nodeKey = NODE_KEYS[index];
      const key = lowerKey(nodeKey);
      if (result.status === 'fulfilled') {
        const metrics = Object.fromEntries(
          Object.keys(ZERO_METRICS).map((field) => [field, asMetric(result.value[field])]),
        );
        nodes[key] = { status: 'ONLINE', metrics };
        nodeStatus[key] = 'ONLINE';
        for (const field of Object.keys(totals)) totals[field] += metrics[field];
      } else {
        nodes[key] = { status: 'OFFLINE' };
        nodeStatus[key] = 'OFFLINE';
      }
    });
    const allOnline = Object.values(nodeStatus).every((status) => status === 'ONLINE');
    return { status: allOnline ? 'SUCCESS' : 'PARTIAL', totals, nodeStatus, nodes };
  }

  async listLocations({ search, city, type } = {}) {
    const settled = await this._queryAll(async (nodeKey, pool) => {
      const filters = [];
      const values = [];
      if (search) {
        filters.push('(name LIKE ? OR address LIKE ? OR city LIKE ?)');
        const pattern = `%${search}%`;
        values.push(pattern, pattern, pattern);
      }
      if (city) {
        filters.push('city = ?');
        values.push(city);
      }
      if (type) {
        filters.push('type = ?');
        values.push(type);
      }
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      const [rows] = await pool.query(
        {
          sql: `SELECT l.location_id, l.node_key, l.name, l.type, l.address, l.city,
                       (SELECT COUNT(*) FROM parking_slots s
                        JOIN parking_areas a ON a.area_id = s.area_id
                        WHERE a.location_id = l.location_id) AS capacity
                FROM locations l ${where} ORDER BY l.name`,
          timeout: this.queryTimeoutMs,
        },
        values,
      );
      return rows.map((row) => ({ ...row, node_key: nodeKey }));
    });
    const locations = [];
    const nodeStatus = {};
    settled.forEach((result, index) => {
      const key = lowerKey(NODE_KEYS[index]);
      if (result.status === 'fulfilled') {
        nodeStatus[key] = 'ONLINE';
        locations.push(...result.value);
      } else {
        nodeStatus[key] = 'OFFLINE';
      }
    });
    return {
      status: Object.values(nodeStatus).every((status) => status === 'ONLINE') ? 'SUCCESS' : 'PARTIAL',
      locations,
      nodeStatus,
    };
  }

  async getNodeHealth() {
    const settled = await this._queryAll(async (_nodeKey, pool) => {
      await pool.query({ sql: 'SELECT 1 AS healthy', timeout: this.queryTimeoutMs });
      return true;
    });
    return Object.fromEntries(
      settled.map((result, index) => [lowerKey(NODE_KEYS[index]), result.status === 'fulfilled' ? 'ONLINE' : 'OFFLINE']),
    );
  }
}

export { METRICS_QUERY };
