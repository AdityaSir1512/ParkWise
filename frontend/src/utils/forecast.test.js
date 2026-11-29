import { describe, expect, it } from 'vitest';
import { buildForecastInput, estimateTimeToFullHours } from './forecast';

describe('buildForecastInput', () => {
  it('builds the exact backend request and model features from a live twin', () => {
    const result = buildForecastInput({
      nodeKey: 'MALL',
      location: { location_id: 7, capacity: 8 },
      targetTimestamp: '2026-11-30T09:00',
      areas: [
        { slots: [{ status: 'OCCUPIED' }, { status: 'AVAILABLE' }] },
        { slots: [{ status: 'RESERVED' }, { status: 'OCCUPIED' }] },
      ],
    });

    expect(result.payload).toEqual({
      node_key: 'MALL',
      location_id: 7,
      current_occupancy: 2,
      target_timestamp: '2026-11-30T09:00',
      lag_occupancy_pct: 25,
    });
    expect(result.features).toEqual({
      hour: 9,
      day: 30,
      day_of_week: 0,
      is_weekend: 0,
      month: 11,
      capacity: 8,
      occupancy_pct: 25,
      lag_occupancy_pct: 25,
    });
  });

  describe('estimateTimeToFullHours', () => {
    it('projects a rough time to full from a rising occupancy forecast', () => {
      expect(estimateTimeToFullHours({
        currentOccupancyPct: 50,
        predictedOccupancyPct: 60,
        targetTimestamp: '1970-01-01T02:00:00Z',
        referenceTime: 0,
      })).toBe(10);
    });

    it('returns no estimate for a flat forecast and zero when already full', () => {
      expect(estimateTimeToFullHours({
        currentOccupancyPct: 40,
        predictedOccupancyPct: 40,
        targetTimestamp: '1970-01-01T02:00:00Z',
        referenceTime: 0,
      })).toBeNull();
      expect(estimateTimeToFullHours({
        currentOccupancyPct: 100,
        predictedOccupancyPct: 70,
        targetTimestamp: 'invalid',
        referenceTime: 0,
      })).toBe(0);
    });
  });

  it('rejects invalid capacity and occupied counts above capacity', () => {
    expect(() => buildForecastInput({
      nodeKey: 'MALL',
      location: { location_id: 7, capacity: 1 },
      targetTimestamp: '2026-11-30T09:00',
      areas: [{ slots: [{ status: 'OCCUPIED' }, { status: 'OCCUPIED' }] }],
    })).toThrow('Live occupied slots exceed the location capacity.');
    expect(() => buildForecastInput({
      nodeKey: 'MALL',
      location: { location_id: 7, capacity: 0 },
      targetTimestamp: '2026-11-30T09:00',
      areas: [],
    })).toThrow('The selected location has no valid capacity.');
  });
});
