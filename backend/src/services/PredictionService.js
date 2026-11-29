import { poolForNode } from '../config/distributedDb.js';
import { parseDateTime } from '../utils/dateTime.js';
import { HttpError } from '../utils/errors.js';

export class PredictionService {
  constructor(poolMap, {
    serviceUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
    fetchImpl = fetch,
    timeoutMs = 10_000,
  } = {}) {
    this.pools = poolMap;
    this.serviceUrl = serviceUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async _request(path, options) {
    let response;
    try {
      response = await this.fetchImpl(`${this.serviceUrl}${path}`, {
        ...options,
        signal: options?.signal ?? AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new HttpError(502, `AI service is unavailable: ${error.message}`, 'AI_SERVICE_UNAVAILABLE');
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new HttpError(502, 'AI service returned an invalid response', 'AI_SERVICE_INVALID_RESPONSE');
    }
    if (!response.ok) {
      throw new HttpError(502, body.detail ?? 'AI service request failed', 'AI_SERVICE_ERROR');
    }
    return body;
  }

  async getMetrics() {
    return this._request('/models/metrics');
  }

  async predict(input) {
    const nodeKey = String(input.node_key ?? '').toUpperCase();
    const pool = poolForNode(this.pools, nodeKey);
    const [locations] = await pool.execute(
      'SELECT location_id, name, capacity FROM locations WHERE location_id = ?',
      [input.location_id],
    );
    if (!locations.length) throw new HttpError(404, 'Location not found');
    const location = locations[0];
    const currentOccupancy = Number(input.current_occupancy);
    if (!Number.isInteger(currentOccupancy) || currentOccupancy < 0 || currentOccupancy > Number(location.capacity)) {
      throw new HttpError(400, 'current_occupancy must be between zero and the location capacity');
    }
    const target = parseDateTime(input.target_timestamp);
    const requestBody = {
      location_id: Number(location.location_id),
      location_name: location.name,
      capacity: Number(location.capacity),
      current_occupancy: currentOccupancy,
      target_timestamp: target.sqlValue.replace(' ', 'T'),
    };
    if (input.lag_occupancy_pct !== undefined) requestBody.lag_occupancy_pct = input.lag_occupancy_pct;
    const prediction = await this._request('/predict', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    if (prediction.status === 'INSUFFICIENT_DATA') return prediction;
    if (prediction.status !== 'SUCCESS') {
      throw new HttpError(502, 'AI service returned an unsupported prediction status', 'AI_SERVICE_INVALID_RESPONSE');
    }
    if (
      typeof prediction.predicted_occupancy_pct !== 'number'
      || !Number.isFinite(prediction.predicted_occupancy_pct)
      || prediction.predicted_occupancy_pct < 0
      || prediction.predicted_occupancy_pct > 100
      || !Number.isInteger(prediction.predicted_occupied_slots)
      || prediction.predicted_occupied_slots < 0
      || prediction.predicted_occupied_slots > Number(location.capacity)
      || !Number.isInteger(prediction.predicted_available_slots)
      || prediction.predicted_available_slots < 0
      || prediction.predicted_available_slots > Number(location.capacity)
      || prediction.predicted_occupied_slots + prediction.predicted_available_slots !== Number(location.capacity)
      || !['LOW', 'MODERATE', 'HIGH'].includes(prediction.demand_level)
      || typeof prediction.model_name !== 'string'
      || !prediction.test_metrics || typeof prediction.test_metrics !== 'object'
    ) {
      throw new HttpError(502, 'AI service returned an incomplete prediction', 'AI_SERVICE_INVALID_RESPONSE');
    }

    const [result] = await pool.execute(
      `INSERT INTO predictions
       (location_id, prediction_time, predicted_occupancy, predicted_available, demand_level)
       VALUES (?, ?, ?, ?, ?)`,
      [
        location.location_id,
        target.sqlValue,
        prediction.predicted_occupancy_pct,
        prediction.predicted_available_slots,
        prediction.demand_level,
      ],
    );
    return { ...prediction, node_key: nodeKey, prediction_id: result.insertId };
  }

  async list(nodeKey, locationId, limit = 100) {
    const pool = poolForNode(this.pools, nodeKey);
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));
    const [rows] = await pool.execute(
      `SELECT prediction_id, location_id, prediction_time, predicted_occupancy,
              predicted_available, demand_level, created_at
       FROM predictions WHERE location_id = ? ORDER BY prediction_time DESC LIMIT ${safeLimit}`,
      [locationId],
    );
    return rows;
  }
}
