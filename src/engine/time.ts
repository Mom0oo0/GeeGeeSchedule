import type { Minutes } from './types';

export const MINUTES_PER_DAY = 24 * 60;

/** Half-open interval overlap: [aStart, aEnd) ∩ [bStart, bEnd) ≠ ∅. Back-to-back is not an overlap. */
export function intervalsOverlap(aStart: Minutes, aEnd: Minutes, bStart: Minutes, bEnd: Minutes): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function toMinutes(hours: number, minutes = 0): Minutes {
  return hours * 60 + minutes;
}

/** Formats minutes as a 24-hour "HH:MM" string (the value format of <input type="time">). */
export function minutesToHhmm(value: Minutes): string {
  const h = Math.floor(value / 60);
  const m = value % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Parses "H:MM" or "HH:MM" (24-hour). Returns null for anything else. */
export function hhmmToMinutes(text: string): Minutes | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m !== 0)) return null;
  return h * 60 + m;
}
