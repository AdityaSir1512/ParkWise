export function slotClass(status) {
  return {
    AVAILABLE: 'slot-available',
    EMPTY: 'slot-available',
    OCCUPIED: 'slot-occupied',
    RESERVED: 'slot-reserved',
    MAINTENANCE: 'slot-maintenance',
  }[status] ?? 'slot-maintenance';
}

export function occupancyCounts(areas = []) {
  const slots = areas.flatMap((area) => area.slots ?? []);
  return {
    total: slots.length,
    available: slots.filter((slot) => slot.status === 'AVAILABLE').length,
    occupied: slots.filter((slot) => slot.status === 'OCCUPIED').length,
    reserved: slots.filter((slot) => slot.status === 'RESERVED').length,
    maintenance: slots.filter((slot) => slot.status === 'MAINTENANCE').length,
  };
}
