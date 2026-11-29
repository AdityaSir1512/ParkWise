export function buildForecastInput({ nodeKey, location, areas, targetTimestamp }) {
  const capacity = Number(location?.capacity);
  const targetDate = new Date(targetTimestamp);
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('The selected location has no valid capacity.');
  if (Number.isNaN(targetDate.valueOf())) throw new Error('Choose a valid target time.');

  const slots = (areas ?? []).flatMap((area) => area.slots ?? []);
  const currentOccupancy = slots.filter((slot) => slot.status === 'OCCUPIED').length;
  if (currentOccupancy > capacity) throw new Error('Live occupied slots exceed the location capacity.');
  const occupancyPct = Number(((currentOccupancy / capacity) * 100).toFixed(4));
  const dayOfWeek = (targetDate.getDay() + 6) % 7;

  return {
    payload: {
      node_key: nodeKey,
      location_id: Number(location.location_id),
      current_occupancy: currentOccupancy,
      target_timestamp: targetTimestamp,
      lag_occupancy_pct: occupancyPct,
    },
    features: {
      hour: targetDate.getHours(),
      day: targetDate.getDate(),
      day_of_week: dayOfWeek,
      is_weekend: Number(dayOfWeek >= 5),
      month: targetDate.getMonth() + 1,
      capacity,
      occupancy_pct: occupancyPct,
      lag_occupancy_pct: occupancyPct,
    },
    currentOccupancy,
    currentOccupancyPct: occupancyPct,
  };
}

export function estimateTimeToFullHours({
  currentOccupancyPct,
  predictedOccupancyPct,
  targetTimestamp,
  referenceTime = Date.now(),
}) {
  const current = Number(currentOccupancyPct);
  const predicted = Number(predictedOccupancyPct);
  if (
    !Number.isFinite(current)
    || !Number.isFinite(predicted)
    || current < 0
    || current > 100
    || predicted < 0
    || predicted > 100
  ) return null;
  if (current === 100) return 0;

  const targetTime = new Date(targetTimestamp).valueOf();
  const hoursToTarget = (targetTime - Number(referenceTime)) / 3_600_000;
  if (!Number.isFinite(hoursToTarget) || hoursToTarget <= 0 || predicted <= current) return null;

  const occupancyRisePerHour = (predicted - current) / hoursToTarget;
  const hoursToFull = (100 - current) / occupancyRisePerHour;
  return Number.isFinite(hoursToFull) ? hoursToFull : null;
}
