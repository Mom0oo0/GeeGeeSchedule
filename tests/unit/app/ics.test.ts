import { describe, expect, it } from 'vitest';
import type { Course, DayOfWeek, Section, Term, TimedMeeting } from '@/engine';
import { occurrencesOf, scheduleToIcs } from '@/lib/calendar/ics';
import { course, section, timed } from '../../support/builders';

// 2026-09-09 is a Wednesday; 2026-12-09 is a Wednesday.
const term: Term = { id: '2026-fall', name: 'Fall 2026', startDate: '2026-09-09', endDate: '2026-12-09' };
const now = new Date('2026-08-01T12:34:56Z');
const iso = (day: number) => new Date(day).toISOString().slice(0, 10);

function ics(courses: { course: Course; sections: Section[] }[], names: Record<string, string> = {}) {
  return scheduleToIcs({
    term,
    courses,
    instructors: Object.fromEntries(
      Object.entries(names).map(([id, name]) => [id, { id, name, rating: null }]),
    ),
    formatCourseCode: (code) => code.replace(/^([A-Z]+)(\d)/, '$1 $2'),
    kindLabel: (kind) => (kind === 'LEC' ? 'Lecture' : kind),
    now,
  });
}

/** The properties of each event, unfolded. */
function events(text: string): Record<string, string>[] {
  const unfolded = text.replace(/\r\n /g, '');
  return unfolded
    .split('BEGIN:VEVENT\r\n')
    .slice(1)
    .map((block) =>
      Object.fromEntries(
        block
          .split('\r\nEND:VEVENT')[0]!
          .split('\r\n')
          .map((line) => {
            const at = line.indexOf(':');
            return [line.slice(0, at), line.slice(at + 1)];
          }),
      ),
    );
}

describe('occurrencesOf', () => {
  const on = (day: DayOfWeek, extra: Partial<TimedMeeting> = {}) =>
    ({ ...timed(day, '10:00', '11:20'), ...extra }) as TimedMeeting;

  it('starts on the first matching weekday on or after the term starts', () => {
    expect(iso(occurrencesOf(on(2), term)!.first)).toBe('2026-09-09'); // the Wednesday itself
    expect(iso(occurrencesOf(on(4), term)!.first)).toBe('2026-09-11'); // Friday of the same week
    expect(iso(occurrencesOf(on(0), term)!.first)).toBe('2026-09-14'); // the next Monday
  });

  it('uses the meeting dates when it has its own', () => {
    const half = occurrencesOf(on(1, { startDate: '2026-10-19', endDate: '2026-11-13' }), term)!;
    expect([iso(half.first), iso(half.last)]).toEqual(['2026-10-20', '2026-11-13']);
  });

  it('counts odd and even weeks from the week the term starts in', () => {
    // Week 1 is the week of Monday 2026-09-07.
    const odd = occurrencesOf(on(4, { weekPattern: 'odd' }), term)!;
    const even = occurrencesOf(on(4, { weekPattern: 'even' }), term)!;
    expect([iso(odd.first), odd.everyWeeks]).toEqual(['2026-09-11', 2]);
    expect([iso(even.first), even.everyWeeks]).toEqual(['2026-09-18', 2]);
    // A Monday class first meets in week 2, so the odd-week one waits for week 3.
    expect(iso(occurrencesOf(on(0, { weekPattern: 'odd' }), term)!.first)).toBe('2026-09-21');
    expect(iso(occurrencesOf(on(0, { weekPattern: 'even' }), term)!.first)).toBe('2026-09-14');
  });

  it('has nothing to offer when no class falls within the dates', () => {
    expect(occurrencesOf(on(0, { startDate: '2026-09-09', endDate: '2026-09-11' }), term)).toBeNull();
  });
});

describe('scheduleToIcs', () => {
  const lecture = section({
    id: 'CSI2110-A00',
    instructorIds: ['i-ann'],
    meetings: [timed(0, '08:30', '09:50'), timed(2, '10:00', '11:20')],
  });
  const csi = course('CSI2110', [{ id: 'A', components: [{ sections: [lecture] }] }]);

  it('writes one weekly event per meeting, in Ottawa time, until the term ends', () => {
    const text = ics([{ course: csi, sections: [lecture] }], { 'i-ann': 'Ann Example' });
    expect(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('BEGIN:VTIMEZONE\r\nTZID:America/Toronto\r\n');
    expect(events(text)).toEqual([
      {
        UID: 'CSI2110-A00-0-2026-fall@geegee-schedule',
        DTSTAMP: '20260801T123456Z',
        'DTSTART;TZID=America/Toronto': '20260914T083000',
        'DTEND;TZID=America/Toronto': '20260914T095000',
        RRULE: 'FREQ=WEEKLY;UNTIL=20261210T045959Z',
        SUMMARY: 'CSI 2110 Lecture A00',
        DESCRIPTION: `${csi.title}\\nAnn Example`,
      },
      {
        UID: 'CSI2110-A00-1-2026-fall@geegee-schedule',
        DTSTAMP: '20260801T123456Z',
        'DTSTART;TZID=America/Toronto': '20260909T100000',
        'DTEND;TZID=America/Toronto': '20260909T112000',
        RRULE: 'FREQ=WEEKLY;UNTIL=20261210T045959Z',
        SUMMARY: 'CSI 2110 Lecture A00',
        DESCRIPTION: `${csi.title}\\nAnn Example`,
      },
    ]);
  });

  it('repeats every other week for odd and even weeks, and once for a single class', () => {
    const lab = section({
      id: 'X-A01',
      kind: 'LAB',
      meetings: [
        { ...timed(4, '13:00', '15:50'), weekPattern: 'even' },
        { ...timed(5, '09:00', '12:00'), startDate: '2026-10-03', endDate: '2026-10-03' },
      ],
    });
    const x = course('X', [{ id: 'A', components: [{ kind: 'LAB', sections: [lab] }] }]);
    const [biweekly, once] = events(ics([{ course: x, sections: [lab] }]));
    expect(biweekly!.RRULE).toBe('FREQ=WEEKLY;INTERVAL=2;UNTIL=20261210T045959Z');
    expect(biweekly!['DTSTART;TZID=America/Toronto']).toBe('20260918T130000');
    expect(once!['DTSTART;TZID=America/Toronto']).toBe('20261003T090000');
    expect(once).not.toHaveProperty('RRULE');
  });

  it('leaves out sections without a time and adds the room when there is one', () => {
    const online = section({ id: 'Y-A00', meetings: [{ type: 'async' }, { type: 'tba' }] });
    const inRoom = section({
      id: 'Y-A01',
      meetings: [
        {
          ...timed(1, '19:00', '24:00'),
          location: { campus: 'Main', building: 'STE', room: 'A0150' },
        },
      ],
    });
    const y = course('Y', [{ id: 'A', components: [{ sections: [online] }, { sections: [inRoom] }] }]);
    const all = events(ics([{ course: y, sections: [online, inRoom] }]));
    expect(all).toHaveLength(1);
    expect(all[0]!.LOCATION).toBe('STE A0150');
    // A class that ends at midnight ends at 00:00 on the next day.
    expect(all[0]!['DTEND;TZID=America/Toronto']).toBe('20260916T000000');
  });

  it('escapes text and folds long lines without splitting a character', () => {
    const long = section({ id: 'Z-A00', instructorIds: ['i-1'], meetings: [timed(0, '10:00', '11:20')] });
    const z = {
      ...course('Z', [{ id: 'A', components: [{ sections: [long] }] }]),
      title: 'Économie, société; et «culture» générale des données à l’ère numérique: séminaire avancé',
    };
    const text = ics([{ course: z, sections: [long] }], { 'i-1': 'Zoë Müller, PhD' });
    const encoder = new TextEncoder();
    for (const line of text.split('\r\n')) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    expect(events(text)[0]!.DESCRIPTION).toBe(
      'Économie\\, société\\; et «culture» générale des données à l’ère numérique: séminaire avancé\\nZoë Müller\\, PhD',
    );
  });
});
