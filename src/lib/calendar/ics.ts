/**
 * Writes a schedule as an iCalendar file (RFC 5545) that Google Calendar, Apple Calendar and
 * Outlook can import: one weekly event per meeting, in Ottawa time, for the dates the meeting runs.
 *
 * Sections without a published time have no place in a calendar and are left out. The data has no
 * holidays or reading week, so the events repeat through them.
 */
import type { Course, Instructor, IsoDate, Section, Term, TimedMeeting } from '@/engine';

export interface CalendarCourse {
  readonly course: Course;
  readonly sections: readonly Section[];
}

export interface CalendarInput {
  readonly term: Term;
  readonly courses: readonly CalendarCourse[];
  readonly instructors: Readonly<Record<string, Instructor>>;
  /** Display name of a course code and of a component kind, in the reader's language. */
  readonly formatCourseCode: (code: string) => string;
  readonly kindLabel: (kind: string) => string;
  /** When the file is written. */
  readonly now: Date;
}

const ZONE = 'America/Toronto';
const DAY_MS = 86_400_000;

/** Eastern time as observed since 2007, so calendars without a zone database place events right. */
const TIME_ZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'TZNAME:EDT',
  'DTSTART:20070311T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'TZNAME:EST',
  'DTSTART:20071104T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/** Calendar dates are handled as UTC midnights, so no local time zone can shift them. */
function toDay(date: IsoDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function compact(day: number): string {
  return new Date(day).toISOString().slice(0, 10).replace(/-/g, '');
}

/** 0 = Monday … 6 = Sunday, as in the course data. */
function weekdayOf(day: number): number {
  return (new Date(day).getUTCDay() + 6) % 7;
}

function mondayOf(day: number): number {
  return day - weekdayOf(day) * DAY_MS;
}

function clock(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}${m}00`;
}

/** A local date and time; 24:00 is written as midnight of the next day. */
function localTime(day: number, minutes: number): string {
  return minutes >= 1440 ? `${compact(day + DAY_MS)}T000000` : `${compact(day)}T${clock(minutes)}`;
}

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Lines longer than 75 bytes continue on the next line after a space, never inside a character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // Continuation lines begin with a space, which counts towards their 75 bytes.
    if (size + bytes > (parts.length === 0 ? 75 : 74)) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export interface Occurrences {
  /** Date of the first class. */
  readonly first: number;
  /** Weeks between classes: 1, or 2 for a class held every other week. */
  readonly everyWeeks: 1 | 2;
  /** Last date a class may fall on. */
  readonly last: number;
}

/**
 * When a meeting's classes fall. Weeks are counted from the Monday of the week the term starts in:
 * that week is week 1 (odd), the next is week 2 (even). Returns null when no class falls within
 * the meeting's dates.
 */
export function occurrencesOf(meeting: TimedMeeting, term: Term): Occurrences | null {
  const from = toDay(meeting.startDate ?? term.startDate);
  const last = toDay(meeting.endDate ?? term.endDate);
  let first = from + ((meeting.day - weekdayOf(from) + 7) % 7) * DAY_MS;
  const everyWeeks = meeting.weekPattern === 'every' ? 1 : 2;
  if (everyWeeks === 2) {
    const weeksIn = Math.round((mondayOf(first) - mondayOf(toDay(term.startDate))) / (7 * DAY_MS));
    const isOddWeek = ((weeksIn % 2) + 2) % 2 === 0;
    if (isOddWeek !== (meeting.weekPattern === 'odd')) first += 7 * DAY_MS;
  }
  return first <= last ? { first, everyWeeks, last } : null;
}

export function scheduleToIcs(input: CalendarInput): string {
  const { term, instructors, now } = input;
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GeeGee Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(term.name)}`,
    `X-WR-TIMEZONE:${ZONE}`,
    ...TIME_ZONE,
  ];

  for (const { course, sections } of input.courses) {
    for (const section of sections) {
      const names = section.instructorIds.flatMap((id) => {
        const name = instructors[id]?.name;
        return name ? [name] : [];
      });
      section.meetings.forEach((meeting, index) => {
        if (meeting.type !== 'timed') return;
        const when = occurrencesOf(meeting, term);
        if (!when) return;
        const summary = `${input.formatCourseCode(course.code)} ${input.kindLabel(section.kind)} ${section.code}`;
        const place = meeting.location
          ? [meeting.location.building, meeting.location.room].filter((part) => part !== '').join(' ')
          : '';
        lines.push(
          'BEGIN:VEVENT',
          `UID:${section.id}-${index}-${term.id}@geegee-schedule`,
          `DTSTAMP:${stamp}`,
          `DTSTART;TZID=${ZONE}:${localTime(when.first, meeting.start)}`,
          `DTEND;TZID=${ZONE}:${localTime(when.first, meeting.end)}`,
        );
        if (when.first + when.everyWeeks * 7 * DAY_MS <= when.last) {
          // The end is given in UTC, as the format requires: 04:59 UTC on the following day is
          // just before or just after midnight in Ottawa, later than any class on the last date.
          const until = `${compact(when.last + DAY_MS)}T045959Z`;
          const interval = when.everyWeeks === 2 ? ';INTERVAL=2' : '';
          lines.push(`RRULE:FREQ=WEEKLY${interval};UNTIL=${until}`);
        }
        lines.push(`SUMMARY:${escapeText(summary)}`);
        lines.push(`DESCRIPTION:${escapeText([course.title, names.join(', ')].filter(Boolean).join('\n'))}`);
        if (place !== '') lines.push(`LOCATION:${escapeText(place)}`);
        lines.push('END:VEVENT');
      });
    }
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
