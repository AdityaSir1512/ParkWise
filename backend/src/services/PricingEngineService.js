import { HttpError } from '../utils/errors.js';
import { parseDateTime } from '../utils/dateTime.js';

const VEHICLE_TYPES = new Set(['BIKE', 'CAR', 'EV', 'PREMIUM']);

const defaultParkingType = (vehicleType) => (
  vehicleType === 'EV' || vehicleType === 'PREMIUM' ? 'COVERED' : 'STANDARD'
);

function rateMatches(rate, start, dayType, parkingType) {
  if (rate.day_type !== 'ALL' && rate.day_type !== dayType) return false;
  if (rate.parking_type !== parkingType) return false;
  const startTime = String(rate.start_time);
  const endTime = String(rate.end_time);
  return startTime <= endTime
    ? start.time >= startTime && (start.time < endTime || (endTime === '23:59:59' && start.time === endTime))
    : start.time >= startTime || start.time < endTime;
}

function dateParts(wallClockMs) {
  const date = new Date(wallClockMs);
  const pad = (value) => String(value).padStart(2, '0');
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hour = date.getUTCHours();
  const minute = date.getUTCMinutes();
  const second = date.getUTCSeconds();
  const weekday = date.getUTCDay();
  return {
    wallClockMs,
    year,
    month,
    day,
    weekday,
    time: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
    dayType: weekday === 0 || weekday === 6 ? 'WEEKEND' : 'WEEKDAY',
  };
}

function secondsSinceMidnight(time) {
  const [hours, minutes, seconds] = String(time).split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

function nextRateBoundary(currentMs, endMs, rates) {
  const currentDate = new Date(currentMs);
  const dayStart = Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth(), currentDate.getUTCDate());
  const candidates = [dayStart + 86_400_000];
  for (let dayOffset = 0; dayOffset <= 1; dayOffset += 1) {
    for (const rate of rates) {
      for (const time of [rate.start_time, rate.end_time]) {
        const boundary = dayStart + dayOffset * 86_400_000 + secondsSinceMidnight(time) * 1000;
        if (boundary > currentMs) candidates.push(boundary);
      }
    }
  }
  return Math.min(endMs, ...candidates);
}

export class PricingEngineService {
  async quote({ pool, locationId, vehicleType, startTime, durationHours, parkingType }) {
    const normalizedVehicleType = String(vehicleType ?? '').toUpperCase();
    if (!VEHICLE_TYPES.has(normalizedVehicleType)) {
      throw new HttpError(400, 'vehicle_type must be BIKE, CAR, EV, or PREMIUM');
    }
    if (!Number.isInteger(Number(locationId)) || Number(locationId) <= 0) {
      throw new HttpError(400, 'A valid location_id is required');
    }
    if (!Number.isFinite(durationHours) || durationHours <= 0) {
      throw new HttpError(400, 'duration_hours must be greater than zero');
    }
    const roundedDuration = Number(durationHours.toFixed(2));
    if (roundedDuration <= 0) {
      throw new HttpError(400, 'duration_hours must be at least 0.01');
    }
    const start = parseDateTime(startTime);
    const resolvedParkingType = String(parkingType ?? defaultParkingType(normalizedVehicleType)).toUpperCase();
    const [rates] = await pool.execute(
      `SELECT rate_id, vehicle_type, parking_type, price_per_hour, start_time, end_time, day_type
       FROM parking_rates
       WHERE location_id = ? AND vehicle_type = ? AND parking_type = ?
       AND day_type IN ('WEEKDAY', 'WEEKEND', 'ALL')
       ORDER BY CASE WHEN day_type = 'ALL' THEN 1 ELSE 0 END, start_time`,
      [locationId, normalizedVehicleType, resolvedParkingType],
    );
    let cursor = start.wallClockMs;
    const endMs = cursor + durationHours * 3_600_000;
    let total = 0;
    const breakdown = [];
    while (cursor < endMs) {
      const current = dateParts(cursor);
      const rate = rates.find((item) => rateMatches(item, current, current.dayType, resolvedParkingType));
      if (!rate) {
        throw new HttpError(422, `No parking rate covers ${current.dayType.toLowerCase()} at ${current.time}`, 'RATE_NOT_FOUND');
      }
      const next = nextRateBoundary(cursor, endMs, rates);
      if (next <= cursor) throw new HttpError(500, 'Pricing window calculation did not advance');
      const segmentHours = (next - cursor) / 3_600_000;
      total += Number(rate.price_per_hour) * segmentHours;
      const previous = breakdown[breakdown.length - 1];
      if (previous?.rate_id === rate.rate_id) {
        previous.duration_hours = Number((previous.duration_hours + segmentHours).toFixed(6));
        previous.cost = Number((previous.cost + Number(rate.price_per_hour) * segmentHours).toFixed(6));
      } else {
        breakdown.push({
          rate_id: rate.rate_id,
          day_type: current.dayType,
          price_per_hour: Number(rate.price_per_hour),
          duration_hours: Number(segmentHours.toFixed(6)),
          cost: Number((Number(rate.price_per_hour) * segmentHours).toFixed(6)),
        });
      }
      cursor = next;
    }

    const totalCost = Math.round(total * 100) / 100;
    const firstRate = rates.find((rate) => rate.rate_id === breakdown[0]?.rate_id);
    return {
      location_id: Number(locationId),
      vehicle_type: normalizedVehicleType,
      parking_type: resolvedParkingType,
      day_type: start.dayType,
      price_per_hour: Number(firstRate.price_per_hour),
      duration_hours: roundedDuration,
      total_cost: totalCost,
      rate_id: firstRate.rate_id,
      rate_breakdown: breakdown,
    };
  }
}
