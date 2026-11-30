/**
 * Turns the records read from uOttawa's public class search into the app's term dataset.
 *
 * Only what the public search states is carried over. Things it does not publish (seat counts,
 * waitlists, rooms, units, teaching mode) are left empty or marked unknown, never guessed.
 */
import type { DayOfWeek, Language } from '@/engine/types';
import type { TermDatasetJson } from '../schemas/termDataset';
import type { RawCourse, RawMeeting, RawSection } from './classSearch';

// The dataset's own JSON shapes, so what is built here is exactly what the schema validates.
type Course = TermDatasetJson['courses'][number];
type Instructor = TermDatasetJson['instructors'][number];
type SectionGroup = Course['sectionGroups'][number];
type Section = SectionGroup['components'][number]['sections'][number];
type Meeting = Section['meetings'][number];

export interface AssembledTerm {
  readonly dataset: TermDatasetJson;
  /** Things left out, with the reason, so a run can report them. */
  readonly skipped: readonly string[];
}

const DAY_CODES: Readonly<Record<string, DayOfWeek>> = { Mo: 0, Tu: 1, We: 2, Th: 3, Fr: 4, Sa: 5, Su: 6 };
const COURSE_CODE = /^[A-Z]{3}\d{4,5}[A-Z]?$/;
const KIND = /^[A-Z]{2,4}$/;
const SECTION_CODE = /^[A-Z0-9]{1,8}$/;
/** Lectures first, then the rest alphabetically, so numbering and display follow the lecture. */
const KIND_ORDER = ['LEC', 'SEM', 'LAB', 'DGD', 'TUT'];
const MAX_MEETINGS = 80;

/**
 * uOttawa encodes the language of instruction in the second digit of the course number:
 * 1 to 4 English, 5 to 8 French, 0 or 9 bilingual or another language.
 */
export function languageOf(courseNumber: string): Language {
  const digit = Number(courseNumber[1]);
  if (digit >= 1 && digit <= 4) return 'en';
  if (digit >= 5 && digit <= 8) return 'fr';
  return 'bilingual';
}

function toMinutes(hhmm: string): number {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Some components are not tied to one lecture: uOttawa lists them under a letter of their own
 * (for example every lab of CHM 1311 is a "Z" section, open to all of its lecture groups).
 *
 * The course's leading component kind (lecture when there is one) marks the real groups. A group
 * without that kind is "floating": each of its components is added to every real group that has
 * no component of that kind of its own, and the floating group disappears once all of its
 * components have found a home. A floating component that every real group already has its own
 * version of is left where it is.
 */
export function shareFloatingComponents<T>(groups: Map<string, Map<string, T[]>>): void {
  const kinds = [...new Set([...groups.values()].flatMap((components) => [...components.keys()]))].sort(
    (a, b) => kindRank(a) - kindRank(b) || a.localeCompare(b),
  );
  const leading = kinds[0];
  if (leading === undefined) return;
  const real = [...groups].filter(([, components]) => components.has(leading));
  const floating = [...groups].filter(([, components]) => !components.has(leading));
  if (real.length === 0 || floating.length === 0) return;

  // What each real group had before anything was shared decides where floating components go.
  const own = new Map(real.map(([id, components]) => [id, new Set(components.keys())]));
  for (const [floatingId, components] of floating) {
    for (const [kind, sections] of [...components]) {
      const targets = real.filter(([id]) => !own.get(id)?.has(kind));
      if (targets.length === 0) continue;
      for (const [, target] of targets) target.set(kind, [...(target.get(kind) ?? []), ...sections]);
      components.delete(kind);
    }
    if (components.size === 0) groups.delete(floatingId);
  }
}

/**
 * A section code is its group followed by a two-digit number: A00 (lecture) goes with A01 and A02
 * (labs, tutorials), AA00 belongs to group AA, and F100 to group F1.
 */
export function groupOf(sectionCode: string): string {
  return sectionCode.length > 2 ? sectionCode.slice(0, -2) : sectionCode;
}

/** "Tu" -> [1]; "MoWe" -> [0, 2]; "N/A" -> []. */
export function daysOf(text: string): DayOfWeek[] {
  const days: DayOfWeek[] = [];
  for (const code of text.match(/[A-Z][a-z]/g) ?? []) {
    const day = DAY_CODES[code];
    if (day !== undefined && !days.includes(day)) days.push(day);
  }
  return days;
}

function meetingsOf(raw: readonly RawMeeting[]): Meeting[] {
  const seen = new Set<string>();
  const meetings: Meeting[] = [];
  for (const line of raw) {
    const start = toMinutes(line.start);
    const end = toMinutes(line.end);
    if (!(start < end) || end > 1440) continue; // "N/A 00:00 - 00:00": no scheduled time
    for (const day of daysOf(line.days)) {
      const key = `${day}|${start}|${end}|${line.startDate ?? ''}|${line.endDate ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      meetings.push({
        type: 'timed',
        day,
        start,
        end,
        weekPattern: 'every',
        ...(line.startDate && line.endDate && line.startDate <= line.endDate
          ? { startDate: line.startDate, endDate: line.endDate }
          : {}),
      });
    }
  }
  // No time published: the section has no place on the weekly grid.
  return meetings.length > 0 ? meetings.slice(0, MAX_MEETINGS) : [{ type: 'async' }];
}

function kindRank(kind: string): number {
  const rank = KIND_ORDER.indexOf(kind);
  return rank === -1 ? KIND_ORDER.length : rank;
}

/** Merges pages that list the same course (a subject split over several queries). */
function mergeCourses(
  courses: readonly RawCourse[],
): Map<string, { title: string; number: string; sections: Map<string, RawSection> }> {
  const merged = new Map<string, { title: string; number: string; sections: Map<string, RawSection> }>();
  for (const course of courses) {
    const code = `${course.subject}${course.number}`;
    let entry = merged.get(code);
    if (!entry) {
      const title = course.title.replace(/\s*\(\+\d+ combined\)\s*$/, '');
      entry = { title, number: course.number, sections: new Map() };
      merged.set(code, entry);
    }
    for (const section of course.sections)
      entry.sections.set(`${section.code}-${section.component}`, section);
  }
  return merged;
}

export function assembleTerm(
  term: { readonly id: string; readonly name: string },
  rawCourses: readonly RawCourse[],
  subjectNames: ReadonlyMap<string, string>,
  collectedAt: string,
): AssembledTerm {
  const skipped: string[] = [];
  const instructorIds = new Map<string, string>();
  const usedInstructorIds = new Set<string>();
  const instructors: Instructor[] = [];
  const dateRanges = new Map<string, number>();

  const instructorId = (name: string): string | null => {
    const clean = name.trim();
    if (clean === '' || /^staff$/i.test(clean)) return null;
    const known = instructorIds.get(clean);
    if (known) return known;
    const base = `i-${slug(clean) || 'unnamed'}`;
    let id = base;
    for (let n = 2; usedInstructorIds.has(id); n++) id = `${base}-${n}`;
    usedInstructorIds.add(id);
    instructorIds.set(clean, id);
    instructors.push({ id, name: clean, rating: null });
    return id;
  };

  const courses: Course[] = [];
  const merged = mergeCourses(rawCourses);
  for (const code of [...merged.keys()].sort()) {
    const entry = merged.get(code)!;
    if (!COURSE_CODE.test(code)) {
      skipped.push(`${code}: course code is not in the usual format`);
      continue;
    }
    const language = languageOf(entry.number);
    const groups = new Map<string, Map<string, Section[]>>();
    const sectionIds = new Set<string>();

    for (const raw of [...entry.sections.values()].sort((a, b) => a.code.localeCompare(b.code))) {
      if (!SECTION_CODE.test(raw.code) || !KIND.test(raw.component)) {
        skipped.push(`${code} ${raw.code}-${raw.component}: section label is not in the usual format`);
        continue;
      }
      let id = `${code}-${raw.code}`;
      if (sectionIds.has(id)) id = `${code}-${raw.code}-${raw.component}`;
      sectionIds.add(id);

      const meetings = meetingsOf(raw.meetings);
      for (const meeting of meetings) {
        if (meeting.type !== 'timed' || !meeting.startDate || !meeting.endDate) continue;
        const range = `${meeting.startDate}|${meeting.endDate}`;
        dateRanges.set(range, (dateRanges.get(range) ?? 0) + 1);
      }
      const ids: string[] = [];
      for (const meeting of raw.meetings) {
        const instructor = instructorId(meeting.instructor);
        if (instructor && !ids.includes(instructor) && ids.length < 8) ids.push(instructor);
      }
      const section: Section = {
        id,
        code: raw.code,
        kind: raw.component,
        instructorIds: ids,
        language,
        delivery: 'unknown',
        meetings,
        availability: {
          // The public search only says Open or Closed. Counts and waitlists need a uoZone login.
          status: raw.status,
          capacity: null,
          enrolled: null,
          waitlistCapacity: null,
          waitlistSize: null,
          reservedSeats: null,
          restrictions: [],
          updatedAt: collectedAt,
        },
      };
      const groupId = groupOf(raw.code);
      let components = groups.get(groupId);
      if (!components) {
        components = new Map<string, Section[]>();
        groups.set(groupId, components);
      }
      const list = components.get(raw.component);
      if (list) list.push(section);
      else components.set(raw.component, [section]);
    }

    shareFloatingComponents(groups);

    const sectionGroups: SectionGroup[] = [...groups.keys()].sort().map((groupId) => {
      const components = groups.get(groupId)!;
      return {
        id: groupId,
        components: [...components.keys()]
          .sort((a, b) => kindRank(a) - kindRank(b) || a.localeCompare(b))
          .map((kind) => ({ kind, sections: components.get(kind)! })),
      };
    });
    if (sectionGroups.length === 0) {
      skipped.push(`${code}: no usable section`);
      continue;
    }
    const department = subjectNames.get(code.slice(0, 3));
    courses.push({
      code,
      title: entry.title || code,
      credits: null,
      ...(department ? { department } : {}),
      sectionGroups,
    });
  }

  // The term runs for the dates most meetings share: the regular session. Sections on other dates
  // (a half term, a block week, a full-year course) keep their own dates.
  const year = /\d{4}/.exec(term.id)?.[0] ?? '2000';
  const regular = [...dateRanges].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  const [startDate = `${year}-01-01`, endDate = `${year}-12-31`] = regular?.split('|') ?? [];

  // A meeting without dates runs for the whole term, so dates equal to the term's are left out.
  for (const course of courses) {
    for (const group of course.sectionGroups) {
      for (const component of group.components) {
        for (const section of component.sections) {
          section.meetings = section.meetings.map((meeting) => {
            if (meeting.type !== 'timed') return meeting;
            if (meeting.startDate !== startDate || meeting.endDate !== endDate) return meeting;
            const { startDate: _start, endDate: _end, ...rest } = meeting;
            return rest;
          });
        }
      }
    }
  }

  return {
    dataset: {
      schemaVersion: 1,
      term: { id: term.id, name: term.name, startDate, endDate },
      generatedAt: collectedAt,
      synthetic: false,
      courses,
      instructors: instructors.sort((a, b) => a.id.localeCompare(b.id)),
    },
    skipped,
  };
}

/** "2026 Fall Term" -> { id: "2026-fall", name: "Fall 2026" }. */
export function termIdentity(label: string): { id: string; name: string } | null {
  const match = /^(\d{4}) (Fall|Winter|Spring\/Summer|Summer|Spring)/i.exec(label.trim());
  if (!match) return null;
  const year = match[1] ?? '';
  const season = (match[2] ?? '').toLowerCase();
  const key = season.startsWith('spring') || season === 'summer' ? 'summer' : season;
  const display = key === 'summer' ? 'Spring-Summer' : key.charAt(0).toUpperCase() + key.slice(1);
  return { id: `${year}-${key}`, name: `${display} ${year}` };
}
