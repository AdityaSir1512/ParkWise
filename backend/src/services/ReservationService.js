import { randomUUID } from 'node:crypto';

import { NODE_KEYS, poolForNode } from '../config/distributedDb.js';
import { durationHours, parseDateTime } from '../utils/dateTime.js';
import { HttpError } from '../utils/errors.js';

const listQuery = `
  SELECT r.reservation_id, r.reservation_code, r.user_id, r.slot_id, r.vehicle_id,
         r.start_time, r.end_time, r.duration_hours, r.total_cost, r.status,
         s.slot_number, a.area_name, l.location_id, l.name AS location_name
  FROM reservations r
  JOIN parking_slots s ON s.slot_id = r.slot_id
  JOIN parking_areas a ON a.area_id = s.area_id
  JOIN locations l ON l.location_id = a.location_id
`;

export class ReservationService {
  constructor(poolMap, pricingEngine) {
    this.pools = poolMap;
    this.pricingEngine = pricingEngine;
  }

  async _validateUserVehicle(userId, vehicleId) {
    const [users] = await this.pools.MALL.execute(
      "SELECT user_id FROM users WHERE user_id = ? AND role IN ('PUBLIC', 'ADMIN')",
      [userId],
    );
    if (!users.length) throw new HttpError(404, 'User not found');
    if (vehicleId !== null && vehicleId !== undefined) {
      const [vehicles] = await this.pools.MALL.execute(
        'SELECT vehicle_id, vehicle_type FROM vehicles WHERE vehicle_id = ? AND user_id = ?',
        [vehicleId, userId],
      );
      if (!vehicles.length) throw new HttpError(400, 'Vehicle does not belong to this user');
      return vehicles[0].vehicle_type;
    }
    return null;
  }

  async create({
    nodeKey,
    locationId,
    slotId,
    userId,
    vehicleId = null,
    startTime,
    endTime,
  }) {
    const normalizedNode = String(nodeKey ?? '').toUpperCase();
    const pool = poolForNode(this.pools, normalizedNode);
    const start = parseDateTime(startTime);
    const end = parseDateTime(endTime);
    const duration = durationHours(start, end);
    const now = parseDateTime(new Date().toISOString());
    if (start.wallClockMs < now.wallClockMs) throw new HttpError(400, 'Reservations must start in the future');
    if (duration <= 0) throw new HttpError(400, 'end_time must be later than start_time');
    if (!Number.isInteger(Number(slotId)) || Number(slotId) <= 0) throw new HttpError(400, 'A valid slot_id is required');
    if (!Number.isInteger(Number(userId)) || Number(userId) <= 0) throw new HttpError(401, 'A valid user is required');
    const registeredVehicleType = await this._validateUserVehicle(userId, vehicleId);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [slots] = await connection.execute(
        `SELECT s.slot_id, s.vehicle_type, s.status
         FROM parking_slots s
         JOIN parking_areas a ON a.area_id = s.area_id
         WHERE s.slot_id = ? AND a.location_id = ?
         FOR UPDATE`,
        [slotId, locationId],
      );
      if (!slots.length) throw new HttpError(404, 'Parking slot not found at this location');
      if (slots[0].status === 'MAINTENANCE') throw new HttpError(409, 'Parking slot is under maintenance');
      if (registeredVehicleType && registeredVehicleType !== slots[0].vehicle_type) {
        throw new HttpError(400, 'The selected slot does not support the registered vehicle type');
      }

      const quote = await this.pricingEngine.quote({
        pool: connection,
        locationId,
        vehicleType: slots[0].vehicle_type,
        startTime,
        durationHours: duration,
      });
      const [overlaps] = await connection.execute(
        `SELECT reservation_id FROM reservations
         WHERE slot_id = ? AND status = 'CONFIRMED'
           AND start_time < ? AND end_time > ?
         FOR UPDATE`,
        [slotId, end.sqlValue, start.sqlValue],
      );
      if (overlaps.length) throw new HttpError(409, 'That slot is already reserved for the selected time');

      const reservationCode = `PW-${randomUUID().replaceAll('-', '').slice(0, 24).toUpperCase()}`;
      const [result] = await connection.execute(
        `INSERT INTO reservations
         (reservation_code, user_id, slot_id, vehicle_id, start_time, end_time, duration_hours, total_cost)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [reservationCode, userId, slotId, vehicleId, start.sqlValue, end.sqlValue, quote.duration_hours, quote.total_cost],
      );
      await connection.commit();
      return {
        reservation_id: result.insertId,
        reservation_code: reservationCode,
        qr_payload: `parkwise://reservation/${reservationCode}`,
        node_key: normalizedNode,
        slot_id: Number(slotId),
        start_time: start.sqlValue,
        end_time: end.sqlValue,
        duration_hours: quote.duration_hours,
        total_cost: quote.total_cost,
        status: 'CONFIRMED',
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async listForUser(userId) {
    const settled = await Promise.allSettled(NODE_KEYS.map(async (nodeKey) => {
      const [rows] = await this.pools[nodeKey].query(
        `${listQuery} WHERE r.user_id = ? AND r.hidden_from_user = FALSE ORDER BY r.start_time DESC LIMIT 500`,
        [userId],
      );
      return rows.map((row) => ({ ...row, node_key: nodeKey }));
    }));
    const reservations = [];
    const nodeStatus = {};
    settled.forEach((result, index) => {
      const nodeKey = NODE_KEYS[index];
      nodeStatus[nodeKey.toLowerCase()] = result.status === 'fulfilled' ? 'ONLINE' : 'OFFLINE';
      if (result.status === 'fulfilled') reservations.push(...result.value);
    });
    return {
      status: Object.values(nodeStatus).every((status) => status === 'ONLINE') ? 'SUCCESS' : 'PARTIAL',
      reservations: reservations.sort((a, b) => String(b.start_time).localeCompare(String(a.start_time))),
      nodeStatus,
    };
  }

  async listAll(nodeKey) {
    const queryNodes = nodeKey ? [String(nodeKey).toUpperCase()] : NODE_KEYS;
    const settled = await Promise.allSettled(queryNodes.map(async (currentNode) => {
      const [rows] = await this.pools[currentNode].query(`${listQuery} ORDER BY r.start_time DESC LIMIT 500`);
      return rows.map((row) => ({ ...row, node_key: currentNode }));
    }));
    const reservations = [];
    const nodeStatus = {};
    settled.forEach((result, index) => {
      const currentNode = queryNodes[index];
      nodeStatus[currentNode.toLowerCase()] = result.status === 'fulfilled' ? 'ONLINE' : 'OFFLINE';
      if (result.status === 'fulfilled') reservations.push(...result.value);
    });
    const userIds = [...new Set(reservations.map((row) => Number(row.user_id)).filter(Number.isInteger))];
    let userLookupStatus = 'ONLINE';
    const userNames = new Map();
    if (userIds.length) {
      const [userResult] = await Promise.allSettled([
        this.pools.MALL.query(
          `SELECT user_id, name FROM users WHERE user_id IN (${userIds.map(() => '?').join(', ')})`,
          userIds,
        ),
      ]);
      if (userResult.status === 'fulfilled') {
        const [users] = userResult.value;
        for (const user of users) userNames.set(Number(user.user_id), user.name);
      } else {
        userLookupStatus = 'OFFLINE';
      }
    }
    const reservationsWithUsers = reservations.map((row) => ({
      ...row,
      user_name: userNames.get(Number(row.user_id)) ?? null,
    }));
    return {
      status: Object.values(nodeStatus).every((status) => status === 'ONLINE') && userLookupStatus === 'ONLINE' ? 'SUCCESS' : 'PARTIAL',
      reservations: reservationsWithUsers.sort((a, b) => String(b.start_time).localeCompare(String(a.start_time))),
      nodeStatus,
      userLookupStatus,
    };
  }

  async getById(nodeKey, reservationId, requestingUserId, isAdmin = false) {
    const pool = poolForNode(this.pools, nodeKey);
    const [rows] = await pool.execute(
      `${listQuery} WHERE r.reservation_id = ?${isAdmin ? '' : ' AND r.user_id = ?'} LIMIT 1`,
      isAdmin ? [reservationId] : [reservationId, requestingUserId],
    );
    if (!rows.length) throw new HttpError(404, 'Reservation not found');
    return { ...rows[0], node_key: String(nodeKey).toUpperCase(), qr_payload: `parkwise://reservation/${rows[0].reservation_code}` };
  }

  async getByCode(nodeKey, reservationCode, requestingUserId, isAdmin = false) {
    const pool = poolForNode(this.pools, nodeKey);
    const [rows] = await pool.execute(
      `${listQuery} WHERE r.reservation_code = ?${isAdmin ? '' : ' AND r.user_id = ?'} LIMIT 1`,
      isAdmin ? [reservationCode] : [reservationCode, requestingUserId],
    );
    if (!rows.length) throw new HttpError(404, 'Reservation not found');
    return { ...rows[0], node_key: String(nodeKey).toUpperCase(), qr_payload: `parkwise://reservation/${rows[0].reservation_code}` };
  }

  async cancel(nodeKey, reservationId, requestingUserId, isAdmin = false) {
    const pool = poolForNode(this.pools, nodeKey);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT reservation_id, user_id, status FROM reservations
         WHERE reservation_id = ?${isAdmin ? '' : ' AND user_id = ?'}
         FOR UPDATE`,
        isAdmin ? [reservationId] : [reservationId, requestingUserId],
      );
      if (!rows.length) throw new HttpError(404, 'Reservation not found');
      if (rows[0].status !== 'CONFIRMED') throw new HttpError(409, 'Only confirmed reservations can be cancelled');
      await connection.execute(
        "UPDATE reservations SET status = 'CANCELLED' WHERE reservation_id = ?",
        [reservationId],
      );
      await connection.commit();
      return { reservation_id: Number(reservationId), status: 'CANCELLED' };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async removeFromHistory(nodeKey, reservationId, userId) {
    const pool = poolForNode(this.pools, nodeKey);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        `SELECT reservation_id, status, hidden_from_user FROM reservations
         WHERE reservation_id = ? AND user_id = ?
         FOR UPDATE`,
        [reservationId, userId],
      );
      if (!rows.length) throw new HttpError(404, 'Reservation not found');
      if (!['CANCELLED', 'COMPLETED'].includes(rows[0].status)) {
        throw new HttpError(409, 'Only cancelled or completed reservations can be removed from history');
      }
      if (!rows[0].hidden_from_user) {
        await connection.execute(
          `UPDATE reservations SET hidden_from_user = TRUE
           WHERE reservation_id = ? AND user_id = ?`,
          [reservationId, userId],
        );
      }
      await connection.commit();
      return { reservation_id: Number(reservationId), removed_from_history: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async updateStatus(nodeKey, reservationId, status) {
    if (status === 'CANCELLED') return this.cancel(nodeKey, reservationId, null, true);
    if (status !== 'COMPLETED') throw new HttpError(400, 'Admin updates may set status to CANCELLED or COMPLETED');
    const pool = poolForNode(this.pools, nodeKey);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        'SELECT status FROM reservations WHERE reservation_id = ? FOR UPDATE',
        [reservationId],
      );
      if (!rows.length) throw new HttpError(404, 'Reservation not found');
      if (rows[0].status !== 'CONFIRMED') throw new HttpError(409, 'Only confirmed reservations can be completed');
      await connection.execute(
        "UPDATE reservations SET status = 'COMPLETED' WHERE reservation_id = ?",
        [reservationId],
      );
      await connection.commit();
      return { reservation_id: Number(reservationId), status: 'COMPLETED' };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
