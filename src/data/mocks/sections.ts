import type {
  Component,
  ComponentKind,
  Course,
  DayOfWeek,
  DeliveryMode,
  Language,
  Location,
  Meeting,
  Minutes,
  Section,
  SectionGroup,
  Term,
  TimedMeeting,
  WeekPattern,
} from '@/engine/types';
import { makeAvailability, type AvailabilityOptions } from './availability';
import { BLOCK_MINUTES, LAB_STARTS, LONG_BLOCK_MINUTES, SLOT_STARTS } from './constants';
import { DEPARTMENTS, type DepartmentKey } from './departments';
import { ALTA_VISTA_CAMPUS, room } from './locations';
import type { Rng } from './prng';

/** Shapes the generic builder can produce. Edge-case shapes are hand-built in edgeCases.ts. */
export type RegularShape = 'lec' | 'lec+lab' | 'lec+tut' | 'lec+dgd' | 'lec+lab+tut' | 'lec+lab+dgd' | 'sem';

export type EdgeShape =
  | 'edge:delivery-modes'
  | 'edge:async-only'
  | 'edge:tba'
  | 'edge:alternating-labs'
  | 'edge:half-term'
  | 'edge:infeasible'
  | 'edge:friday-only'
  | 'edge:evening-weekend';

export interface CourseSpec {
  readonly code: string;
  readonly title: string;
  readonly dept: DepartmentKey;
  readonly language: 'en' | 'fr';
  readonly credits: number;
  readonly shape: RegularShape | EdgeShape;
  /** Fixed number of section groups; drawn at random when omitted. */
  readonly groups?: number;
  readonly description?: string;
  /** Non-lecture sections are taught in both languages. */
  readonly bilingualSections?: boolean;
  /** Taught at the Roger Guindon (Alta Vista) campus instead of the main campus. */
  readonly altaVista?: boolean;
  /** Program reservation on group A's lecture. */
  readonly reservedFor?: string;
  /** Group A's lecture lists two instructors. */
  readonly coTaught?: boolean;
  /** Pinned lecturers by group index (cycled); used to place featured rating cases. */
  readonly lecturers?: readonly string[];
}

export interface BuildContext {
  readonly rng: Rng;
  readonly term: Term;
  readonly spec: CourseSpec;
  /** Instructor IDs this course may draw from. */
  readonly pool: readonly string[];
  /** Upper bound on alternative sections per non-lecture component. */
  readonly maxAlternatives: number;
}

export const GROUP_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface TimedOptions {
  readonly weekPattern?: WeekPattern;
  readonly startDate?: string;
  readonly endDate?: string;
}

/** Builds a timed meeting, omitting absent optional keys (exactOptionalPropertyTypes). */
export function timed(
  day: DayOfWeek,
  start: Minutes,
  minutes: Minutes,
  options: TimedOptions = {},
): TimedMeeting {
  return {
    type: 'timed',
    day,
    start,
    end: start + minutes,
    weekPattern: options.weekPattern ?? 'every',
    ...(options.startDate === undefined ? {} : { startDate: options.startDate }),
    ...(options.endDate === undefined ? {} : { endDate: options.endDate }),
  };
}

export interface SectionSpec {
  readonly code: string;
  readonly kind: ComponentKind;
  readonly meetings: readonly Meeting[];
  readonly instructorIds: readonly string[];
  readonly delivery?: DeliveryMode;
  readonly language?: Language;
  readonly availability?: AvailabilityOptions;
}

function pickLocation(ctx: BuildContext, kind: ComponentKind): Location {
  if (ctx.spec.altaVista === true) return room(ctx.rng, 'RGN', ALTA_VISTA_CAMPUS);
  const dept = DEPARTMENTS[ctx.spec.dept];
  return room(ctx.rng, ctx.rng.pick(kind === 'LAB' ? dept.labBuildings : dept.lectureBuildings));
}

/**
 * Attaches rooms by delivery mode: in-person sections meet in one room, hybrid sections have
 * a room only for their first timed meeting (the rest are online), online sections have none.
 */
function placeMeetings(
  ctx: BuildContext,
  kind: ComponentKind,
  delivery: DeliveryMode,
  meetings: readonly Meeting[],
) {
  if (delivery === 'online') return [...meetings];
  const location = pickLocation(ctx, kind);
  let placed = false;
  return meetings.map((meeting): Meeting => {
    if (meeting.type !== 'timed' || (delivery === 'hybrid' && placed)) return meeting;
    placed = true;
    return { ...meeting, location };
  });
}

export function makeSection(ctx: BuildContext, spec: SectionSpec): Section {
  const delivery = spec.delivery ?? 'in-person';
  const defaultLanguage: Language =
    ctx.spec.bilingualSections === true && spec.kind !== 'LEC' ? 'bilingual' : ctx.spec.language;
  return {
    id: `${ctx.spec.code}-${spec.code}`,
    code: spec.code,
    kind: spec.kind,
    instructorIds: [...spec.instructorIds],
    language: spec.language ?? defaultLanguage,
    delivery,
    meetings: placeMeetings(ctx, spec.kind, delivery, spec.meetings),
    availability: makeAvailability(ctx.rng, spec.kind, spec.availability),
  };
}

/** Lecturer(s) for group `g`: pinned, drawn from the pool, or none (instructor TBA). */
export function lecturerIds(ctx: BuildContext, g: number): string[] {
  const { rng, spec, pool } = ctx;
  const pinned = spec.lecturers?.[g % spec.lecturers.length];
  const primary = pinned ?? (rng.chance(0.07) ? undefined : rng.pick(pool));
  if (primary === undefined) return [];
  if (spec.coTaught === true && g === 0) {
    const others = pool.filter((id) => id !== primary);
    return others.length > 0 ? [primary, rng.pick(others)] : [primary];
  }
  return [primary];
}

/** Labs and tutorials usually list no instructor (TAs are not published), sometimes the lecturer. */
export function supportStaffIds(ctx: BuildContext, lecturers: readonly string[]): string[] {
  const roll = ctx.rng.next();
  if (roll < 0.6) return [];
  if (roll < 0.85) return lecturers.slice(0, 1);
  return [ctx.rng.pick(ctx.pool)];
}

export function sectionCode(letter: string, n: number): string {
  return `${letter}${String(n).padStart(2, '0')}`;
}

function overlaps(a: TimedMeeting, b: TimedMeeting): boolean {
  return a.day === b.day && a.start < b.end && b.start < a.end;
}

const LECTURE_PATTERNS: readonly (readonly DayOfWeek[])[] = [
  [0, 2],
  [1, 3],
  [0, 3],
  [1, 4],
  [2, 4],
];

// Mid-day slots dominate; 8:30 and evenings are rarer, as on the real timetable.
const LECTURE_SLOT_WEIGHTS = [7, 12, 12, 12, 12, 9, 5, 2];

function drawLecture(rng: Rng, seminar: boolean): TimedMeeting[] {
  if (seminar) return [timed(rng.int(0, 4) as DayOfWeek, rng.pick(LAB_STARTS), LONG_BLOCK_MINUTES)];
  const start = rng.weighted(SLOT_STARTS.map((s, i) => [s, LECTURE_SLOT_WEIGHTS[i] ?? 1] as const));
  return rng.pick(LECTURE_PATTERNS).map((day) => timed(day, start, BLOCK_MINUTES));
}

/**
 * A single weekly slot for a lab or tutorial that never overlaps the group's own lecture
 * (an unschedulable pairing is a deliberate edge case elsewhere, not an accident here).
 */
function drawSupportSlot(
  rng: Rng,
  kind: ComponentKind,
  lecture: readonly TimedMeeting[],
  taken: Set<string>,
): TimedMeeting {
  const starts = kind === 'LAB' ? LAB_STARTS : SLOT_STARTS.slice(0, -1);
  const minutes = kind === 'LAB' ? LONG_BLOCK_MINUTES : BLOCK_MINUTES;
  const fits = (m: TimedMeeting) => !lecture.some((l) => overlaps(l, m));
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = timed(rng.int(0, 4) as DayOfWeek, rng.pick(starts), minutes);
    const key = `${candidate.day}:${candidate.start}`;
    if (fits(candidate) && !taken.has(key)) {
      taken.add(key);
      return candidate;
    }
  }
  // Dense components can exhaust distinct slots; a duplicate time is still realistic.
  for (const day of [0, 1, 2, 3, 4] as const) {
    for (const start of starts) {
      const candidate = timed(day, start, minutes);
      if (fits(candidate)) return candidate;
    }
  }
  throw new Error('No lecture-free slot available');
}

const EXTRA_KINDS: Readonly<Record<RegularShape, readonly ComponentKind[]>> = {
  lec: [],
  sem: [],
  'lec+lab': ['LAB'],
  'lec+tut': ['TUT'],
  'lec+dgd': ['DGD'],
  'lec+lab+tut': ['LAB', 'TUT'],
  'lec+lab+dgd': ['LAB', 'DGD'],
};

export function assembleCourse(spec: CourseSpec, sectionGroups: readonly SectionGroup[]): Course {
  const dept = DEPARTMENTS[spec.dept];
  return {
    code: spec.code,
    title: spec.title,
    credits: spec.credits,
    faculty: dept.faculty,
    department: dept.department,
    ...(spec.description === undefined ? {} : { description: spec.description }),
    sectionGroups,
  };
}

/** Generic uOttawa-style course: 1–3 lettered groups, each a lecture plus optional labs/tutorials. */
export function buildRegularCourse(ctx: BuildContext, shape: RegularShape): Course {
  const { rng, spec } = ctx;
  const groupCount =
    spec.groups ??
    rng.weighted([
      [1, 45],
      [2, 35],
      [3, 20],
    ] as const);
  const deptRestrictions = DEPARTMENTS[spec.dept].restrictions;
  const usedLectureTimes = new Set<string>();
  const groups: SectionGroup[] = [];

  for (let g = 0; g < groupCount; g++) {
    const letter = GROUP_LETTERS[g] ?? 'Z';
    let lecture = drawLecture(rng, shape === 'sem');
    // Parallel groups of one course are offered at different times.
    for (let tries = 0; tries < 20 && usedLectureTimes.has(lectureKey(lecture)); tries++) {
      lecture = drawLecture(rng, shape === 'sem');
    }
    usedLectureTimes.add(lectureKey(lecture));

    const lecturers = lecturerIds(ctx, g);
    const restriction =
      g === 0 && spec.reservedFor !== undefined
        ? spec.reservedFor
        : deptRestrictions.length > 0 && rng.chance(0.12)
          ? rng.pick(deptRestrictions)
          : undefined;
    const lectureKind: ComponentKind = shape === 'sem' ? 'SEM' : 'LEC';
    const components: Component[] = [
      {
        kind: lectureKind,
        sections: [
          makeSection(ctx, {
            code: sectionCode(letter, 0),
            kind: lectureKind,
            meetings: lecture,
            instructorIds: lecturers,
            availability: {
              ...(restriction === undefined ? {} : { restriction }),
              canCancel: groupCount > 1 && g > 0,
            },
          }),
        ],
      },
    ];

    let n = 1;
    for (const kind of EXTRA_KINDS[shape]) {
      const max = kind === 'LAB' ? ctx.maxAlternatives : Math.min(3, ctx.maxAlternatives);
      const count = rng.int(1, Math.max(1, max));
      const taken = new Set<string>();
      const sections: Section[] = [];
      for (let i = 0; i < count; i++) {
        sections.push(
          makeSection(ctx, {
            code: sectionCode(letter, n++),
            kind,
            meetings: [drawSupportSlot(rng, kind, lecture, taken)],
            instructorIds: supportStaffIds(ctx, lecturers),
            availability: { canCancel: i > 0 },
          }),
        );
      }
      components.push({ kind, sections });
    }
    groups.push({ id: letter, components });
  }
  return assembleCourse(spec, groups);
}

function lectureKey(meetings: readonly TimedMeeting[]): string {
  return meetings.map((m) => `${m.day}:${m.start}`).join(',');
}
