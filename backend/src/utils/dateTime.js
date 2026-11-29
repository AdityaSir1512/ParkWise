import { HttpError } from './errors.js';

const timeZone = () => process.env.FACILITY_TIME_ZONE ?? 'Asia/Kolkata';

function wallClockParts(date) {
  const values = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(values.filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));
}

function makeParts(year, month, day, hour, minute, second, instantMs) {
  const wallClockMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const weekday = new Date(wallClockMs).getUTCDay();
  const pad = (value) => String(value).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    time: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
    sqlValue: `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)}:${pad(second)}`,
    wallClockMs,
    instantMs,
    dayType: weekday === 0 || weekday === 6 ? 'WEEKEND' : 'WEEKDAY',
  };
}

export function parseDateTime(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Date/time values must be strings', 'INVALID_DATETIME');
  }

  const localMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const [, yearText, monthText, dayText, hourText, minuteText, secondText = '0'] = localMatch;
    const parts = [yearText, monthText, dayText, hourText, minuteText, secondText].map(Number);
    const [year, month, day, hour, minute, second] = parts;
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    if (
      date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day
      || hour > 23 || minute > 59 || second > 59
    ) {
      throw new HttpError(400, 'Invalid date/time value', 'INVALID_DATETIME');
    }
    return makeParts(year, month, day, hour, minute, second, date.valueOf());
  }

  const instant = new Date(value);
  if (Number.isNaN(instant.valueOf())) {
    throw new HttpError(400, 'Invalid date/time value', 'INVALID_DATETIME');
  }
  const parts = wallClockParts(instant);
  return makeParts(parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second, instant.valueOf());
}

export function durationHours(start, end) {
  return (end.wallClockMs - start.wallClockMs) / 3_600_000;
}
