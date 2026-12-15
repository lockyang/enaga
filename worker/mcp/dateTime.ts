import type { DriveActiveSnapshot } from '../../src/core/types';

/**
 * Returns true if the given IANA time zone identifier is valid.
 */
export function isValidTimeZone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Infers the user's preferred IANA time zone from an explicit override or the
 * most recently updated non-UTC task in the snapshot.
 */
export function inferUserTimeZone(snapshot: DriveActiveSnapshot, explicitTz?: string): string {
  if (typeof explicitTz === 'string' && isValidTimeZone(explicitTz)) {
    return explicitTz.trim();
  }
  let bestTz: string | null = null;
  let bestUpdated = -Infinity;
  for (const task of snapshot.tasks) {
    if (task.deletedAt !== null) continue;
    const tz = task.timeZone?.trim();
    if (!tz || tz.toUpperCase() === 'UTC' || !isValidTimeZone(tz)) continue;
    if (task.updatedAt >= bestUpdated) {
      bestUpdated = task.updatedAt;
      bestTz = tz;
    }
  }
  return bestTz ?? 'UTC';
}

function getTimeZoneParts(epochMs: number, timeZone: string): Record<string, string> {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(epochMs));
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return map;
}

/**
 * Formats an epoch timestamp as YYYY-MM-DD in the given IANA time zone.
 */
export function formatDateInTimeZone(epochMs: number, timeZone: string): string {
  const p = getTimeZoneParts(epochMs, timeZone);
  return `${p.year ?? '1970'}-${p.month ?? '01'}-${p.day ?? '01'}`;
}

/**
 * Builds a Date whose local fields match the wall-clock date/time in timeZone,
 * suitable as referenceDate for parseQuickAddInput in UTC Worker environments.
 */
export function toWallClockDate(epochMs: number, timeZone: string): Date {
  const p = getTimeZoneParts(epochMs, timeZone);
  return new Date(
    Number(p.year ?? 1970),
    Number(p.month ?? 1) - 1,
    Number(p.day ?? 1),
    Number(p.hour ?? 0) % 24,
    Number(p.minute ?? 0),
    Number(p.second ?? 0),
  );
}

/**
 * Adds a whole number of days to a YYYY-MM-DD calendar date.
 */
export function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}
