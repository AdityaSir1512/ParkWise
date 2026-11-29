import { poolForNode } from '../config/distributedDb.js';
import { parseDateTime } from '../utils/dateTime.js';
import { HttpError } from '../utils/errors.js';

const slotQuery = `
  SELECT s.slot_id, s.area_id, s.slot_number, s.vehicle_type,
         CASE
           WHEN s.status IN ('OCCUPIED', 'MAINTENANCE') THEN s.status
           WHEN EXISTS (
             SELECT 1 FROM reservations r
             WHERE r.slot_id = s.slot_id AND r.status = 'CONFIRMED'
               AND r.start_time <= ? AND r.end_time > ?
           ) THEN 'RESERVED'
           ELSE s.status
         END AS status,
         s.updated_at
  FROM parking_slots s
  JOIN parking_areas a ON a.area_id = s.area_id
`;

export class DigitalTwinService {
  constructor(poolMap) {
    this.pools = poolMap;
  }

  async getLocationTree(nodeKey, locationId) {
    const pool = poolForNode(this.pools, nodeKey);
    const now = parseDateTime(new Date().toISOString()).sqlValue;
    const [locations] = await pool.execute(
      'SELECT location_id, node_key, name, type, address, city, capacity FROM locations WHERE location_id = ?',
      [locationId],
    );
    if (!locations.length) throw new HttpError(404, 'Location not found');
    const [areas] = await pool.execute(
      'SELECT area_id, location_id, area_name, floor, capacity FROM parking_areas WHERE location_id = ? ORDER BY floor, area_id',
      [locationId],
    );
    const [slots] = await pool.execute(
      `${slotQuery} WHERE a.location_id = ? ORDER BY a.floor, s.slot_number`,
      [now, now, locationId],
    );
    const areasById = new Map(areas.map((area) => [Number(area.area_id), { ...area, slots: [] }]));
    for (const slot of slots) areasById.get(Number(slot.area_id))?.slots.push(slot);
    return {
      node_key: String(nodeKey).toUpperCase(),
      location: locations[0],
      areas: [...areasById.values()],
    };
  }

  async listSlots(nodeKey, { locationId, areaId }) {
    if (!locationId && !areaId) throw new HttpError(400, 'location_id or area_id is required');
    const pool = poolForNode(this.pools, nodeKey);
    const now = parseDateTime(new Date().toISOString()).sqlValue;
    const clauses = [];
    const params = [];
    if (locationId) {
      clauses.push('a.location_id = ?');
      params.push(locationId);
    }
    if (areaId) {
      clauses.push('s.area_id = ?');
      params.push(areaId);
    }
    const [rows] = await pool.execute(
      `${slotQuery} WHERE ${clauses.join(' AND ')} ORDER BY a.floor, s.slot_number`,
      [now, now, ...params],
    );
    return rows;
  }

  async updateSlotStatus(nodeKey, slotId, status) {
    if (!['AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE'].includes(status)) {
      throw new HttpError(400, 'Invalid slot status');
    }
    const pool = poolForNode(this.pools, nodeKey);
    const [result] = await pool.execute(
      'UPDATE parking_slots SET status = ? WHERE slot_id = ?',
      [status, slotId],
    );
    if (!result.affectedRows) {
      const [rows] = await pool.execute('SELECT slot_id FROM parking_slots WHERE slot_id = ?', [slotId]);
      if (!rows.length) throw new HttpError(404, 'Parking slot not found');
    }
    return { slot_id: Number(slotId), status };
  }
}
