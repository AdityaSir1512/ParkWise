import { describe, expect, it } from 'vitest';
import { occupancyCounts, slotClass } from './parking';

describe('slotClass', () => {
  it('maps every digital-twin state to its visual class', () => {
    expect(slotClass('AVAILABLE')).toBe('slot-available');
    expect(slotClass('EMPTY')).toBe('slot-available');
    expect(slotClass('OCCUPIED')).toBe('slot-occupied');
    expect(slotClass('RESERVED')).toBe('slot-reserved');
    expect(slotClass('MAINTENANCE')).toBe('slot-maintenance');
    expect(slotClass('unexpected')).toBe('slot-maintenance');
  });
});

describe('occupancyCounts', () => {
  it('aggregates statuses across areas and tolerates areas without slots', () => {
    expect(occupancyCounts([
      { slots: [{ status: 'AVAILABLE' }, { status: 'OCCUPIED' }] },
      { slots: [{ status: 'RESERVED' }, { status: 'MAINTENANCE' }] },
      {},
    ])).toEqual({ total: 4, available: 1, occupied: 1, reserved: 1, maintenance: 1 });
  });
});

