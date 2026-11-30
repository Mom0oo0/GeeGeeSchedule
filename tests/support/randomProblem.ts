/**
 * Seeded random ScheduleProblem generator for differential and property tests.
 * Data is realistic in shape but biased toward edge cases: shared time slots, back-to-back and off-by-ten
 * meetings, alternating weeks, half-term date ranges touching at a boundary, unknown counts, unrated instructors.
 * Same seed and size → identical problem, on every machine (no Math.random, no Date.now).
 */
import type {
  Availability,
  AvailabilityStatus,
  ComponentKind,
  Course,
  DayOfWeek,
  DeliveryMode,
  HardConstraints,
  Language,
  Meeting,
  RankingPreferences,
  ScheduleProblem,
  Section,
  SectionGroup,
  Term,
  TimeBlock,
  TimedMeeting,
  WeekPattern,
} from '@/engine/types';

export interface RandomProblemSize {
  /** Exact number of courses; 0 gives the degenerate empty problem. Default: random 1–5. */
  readonly courses: number;
  /** Per-course upper bounds; actual counts are drawn uniformly from 1..max. */
  readonly maxGroups: number;
  readonly maxComponents: number;
  readonly maxSectionsPerComponent: number;
  readonly maxMeetingsPerSection: number;
  /** Upper bound on the unfiltered cartesian product (Π options per course). */
  readonly maxCombinations: number;
}

export const DEFAULT_RANDOM_PROBLEM_SIZE: Omit<RandomProblemSize, 'courses'> = {
  maxGroups: 3,
  maxComponents: 3,
  maxSectionsPerComponent: 3,
  maxMeetingsPerSection: 3,
  maxCombinations: 20_000,
};

/** mulberry32: tiny, fast, good enough for test data, and identical across JS engines. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Rng {
  private readonly next: () => number;
  constructor(seed: number) {
    this.next = mulberry32(seed);
  }
  float(): number {
    return this.next();
  }
  /** Inclusive on both ends. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]!;
  }
  weighted<T>(entries: readonly (readonly [T, number])[]): T {
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let r = this.next() * total;
    for (const [value, w] of entries) {
      r -= w;
      if (r < 0) return value;
    }
    return entries[entries.length - 1]![0];
  }
  /** Distinct items, in random order. */
  sample<T>(items: readonly T[], count: number): T[] {
    const pool = [...items];
    const out: T[] = [];
    while (out.length < count && pool.length > 0)
      out.push(pool.splice(Math.floor(this.next() * pool.length), 1)[0]!);
    return out;
  }
}

const TERM: Term = { id: '2026-fall', name: 'Fall 2026', startDate: '2026-09-02', endDate: '2026-12-01' };
const TERM_DAYS = 90;
const DAY_START = 480; // 8:00
const DAY_END = 1320; // 22:00
const DURATIONS = [50, 80, 90, 110, 120, 150, 170, 180] as const;
const INSTRUCTOR_POOL = [
  'prof-01',
  'prof-02',
  'prof-03',
  'prof-04',
  'prof-05',
  'prof-06',
  'prof-07',
] as const;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function termDate(offsetDays: number): string {
  const [y, m, d] = TERM.startDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}

interface Slot {
  readonly day: DayOfWeek;
  readonly start: number;
  readonly end: number;
}

/** Shared per problem so later meetings can collide with, abut, or nearly miss earlier ones. */
class SlotPool {
  private readonly slots: Slot[] = [];
  private readonly rng: Rng;
  private readonly derivedChance: number;
  constructor(rng: Rng, derivedChance: number) {
    this.rng = rng;
    this.derivedChance = derivedChance;
  }

  next(): Slot {
    const slot = this.derived() ?? this.fresh();
    this.slots.push(slot);
    return slot;
  }

  all(): readonly Slot[] {
    return this.slots;
  }

  private fresh(): Slot {
    const rng = this.rng;
    const day = (rng.chance(0.95) ? rng.int(0, 4) : rng.int(5, 6)) as DayOfWeek;
    const duration = rng.chance(0.7) ? rng.pick(DURATIONS) : 10 * rng.int(5, 18);
    let start = rng.chance(0.6) ? DAY_START + 30 * rng.int(0, 27) : DAY_START + 10 * rng.int(0, 83);
    if (start + duration > DAY_END) start = DAY_END - duration;
    return { day, start, end: start + duration };
  }

  private derived(): Slot | null {
    const rng = this.rng;
    if (this.slots.length === 0 || !rng.chance(this.derivedChance)) return null;
    const base = rng.pick(this.slots);
    const length = base.end - base.start;
    const duration = rng.chance(0.5) ? length : rng.pick(DURATIONS);
    const variant = rng.int(0, 5);
    let candidate: Slot;
    switch (variant) {
      case 0: // identical
        candidate = base;
        break;
      case 1: // starts exactly when base ends
        candidate = { day: base.day, start: base.end, end: base.end + duration };
        break;
      case 2: // ends exactly when base starts
        candidate = { day: base.day, start: base.start - duration, end: base.start };
        break;
      case 3: {
        // off by ten or thirty minutes: partial overlap or a tiny gap
        const shift = rng.pick([-30, -10, 10, 30]);
        candidate = { day: base.day, start: base.start + shift, end: base.start + shift + length };
        break;
      }
      case 4: // same times, another day
        candidate = { day: rng.int(0, 4) as DayOfWeek, start: base.start, end: base.end };
        break;
      default: {
        // overlapping by exactly one minute-grid step at the end
        const start = base.end - 10;
        candidate = { day: base.day, start, end: start + duration };
      }
    }
    return candidate.start >= DAY_START && candidate.end <= DAY_END && candidate.start < candidate.end
      ? candidate
      : null;
  }
}

function weekPattern(rng: Rng): WeekPattern {
  return rng.weighted<WeekPattern>([
    ['every', 80],
    ['odd', 10],
    ['even', 10],
  ]);
}

/** Mostly full-term; otherwise a half-term split whose boundary may touch (same day) or not. */
function dateRange(rng: Rng): Pick<TimedMeeting, 'startDate' | 'endDate'> {
  if (!rng.chance(0.15)) return {};
  const split = rng.pick([44, 45, 46]);
  switch (rng.int(0, 3)) {
    case 0:
      return { endDate: termDate(45) };
    case 1:
      return { startDate: termDate(split) };
    case 2: {
      const a = rng.int(0, TERM_DAYS);
      const b = rng.int(a, TERM_DAYS);
      return { startDate: termDate(a), endDate: termDate(b) };
    }
    default:
      return { startDate: TERM.startDate, endDate: termDate(split) };
  }
}

function meeting(rng: Rng, slots: SlotPool, delivery: DeliveryMode): Meeting {
  const roll = rng.float();
  if (roll < 0.05) return { type: 'tba' };
  if (roll < (delivery === 'online' ? 0.25 : 0.08)) return { type: 'async' };
  const slot = slots.next();
  return {
    type: 'timed',
    day: slot.day,
    start: slot.start,
    end: slot.end,
    weekPattern: weekPattern(rng),
    ...dateRange(rng),
  };
}

/** Skewed toward one or two meetings, like real sections; three is the adversarial tail. */
function meetingCount(rng: Rng, max: number): number {
  return Math.min(
    max,
    rng.weighted([
      [1, 50],
      [2, 35],
      [3, 15],
    ] as const),
  );
}

function nullable<T>(rng: Rng, p: number, value: () => T): T | null {
  return rng.chance(p) ? null : value();
}

function availability(rng: Rng, harsh: boolean): Availability {
  const status = rng.weighted<AvailabilityStatus>(
    harsh
      ? [
          ['open', 47],
          ['waitlist', 20],
          ['closed', 12],
          ['unknown', 15],
          ['cancelled', 6],
        ]
      : [
          ['open', 80],
          ['waitlist', 9],
          ['closed', 4],
          ['unknown', 5],
          ['cancelled', 2],
        ],
  );
  const capacity = nullable(rng, 0.2, () => rng.int(10, 200));
  return {
    status,
    capacity,
    enrolled: nullable(rng, 0.2, () => rng.int(0, capacity ?? 200)),
    waitlistCapacity: nullable(rng, 0.25, () => (rng.chance(0.15) ? 0 : rng.int(1, 40))),
    waitlistSize: nullable(rng, 0.25, () => rng.int(0, 50)),
    reservedSeats: nullable(rng, 0.8, () => rng.int(0, 20)),
    restrictions: [],
    updatedAt: '2026-08-15T12:00:00Z',
  };
}

interface CourseShape {
  /** groups[g][c] = number of sections in component c of group g. */
  readonly groups: readonly (readonly number[])[];
}

function optionCount(shape: CourseShape): number {
  return shape.groups.reduce((sum, components) => sum + components.reduce((p, n) => p * n, 1), 0);
}

function randomShape(rng: Rng, size: Omit<RandomProblemSize, 'courses'>): CourseShape {
  const groups = Array.from({ length: rng.int(1, size.maxGroups) }, () =>
    Array.from({ length: rng.int(1, size.maxComponents) }, () => rng.int(1, size.maxSectionsPerComponent)),
  );
  return { groups };
}

/**
 * Whole-problem rejection first (keeps courses exchangeable); if that keeps failing, fall back to fitting each
 * course into the remaining budget, retrying it and eventually shrinking to a single option.
 */
function problemShapes(
  rng: Rng,
  courseCount: number,
  size: Omit<RandomProblemSize, 'courses'>,
): CourseShape[] {
  for (let attempt = 0; attempt < 10; attempt++) {
    const shapes = Array.from({ length: courseCount }, () => randomShape(rng, size));
    if (shapes.reduce((p, s) => p * optionCount(s), 1) <= size.maxCombinations) return shapes;
  }
  const shapes: CourseShape[] = [];
  let product = 1;
  for (let c = 0; c < courseCount; c++) {
    const budget = Math.floor(size.maxCombinations / product);
    let shape = randomShape(rng, size);
    for (let retry = 0; optionCount(shape) > budget; retry++) {
      shape =
        retry < 5
          ? randomShape(rng, size)
          : randomShape(rng, {
              ...size,
              maxGroups: Math.max(1, size.maxGroups - (retry - 4)),
              maxComponents: Math.max(1, size.maxComponents - (retry - 4)),
              maxSectionsPerComponent: Math.max(1, size.maxSectionsPerComponent - (retry - 4)),
            });
    }
    shapes.push(shape);
    product *= optionCount(shape);
  }
  return shapes;
}

function courseCode(rng: Rng, used: Set<string>): string {
  for (;;) {
    let letters = Array.from({ length: 3 }, () => LETTERS.charAt(rng.int(0, LETTERS.length - 1))).join('');
    // Occasional lowercase so key tie-breaks exercise UTF-16 order ('Z' < 'a') rather than locale order.
    if (rng.chance(0.1)) letters = letters.toLowerCase();
    const code = `${letters}${rng.int(1000, 4999)}`;
    if (!used.has(code)) {
      used.add(code);
      return code;
    }
  }
}

function buildCourse(
  rng: Rng,
  slots: SlotPool,
  code: string,
  shape: CourseShape,
  size: Omit<RandomProblemSize, 'courses'>,
  harsh: boolean,
): Course {
  const groups: SectionGroup[] = shape.groups.map((components, g) => {
    const groupId = LETTERS[g]!;
    return {
      id: groupId,
      components: components.map((sectionCount, c) => {
        const kind: ComponentKind = c === 0 ? 'LEC' : rng.pick<ComponentKind>(['LAB', 'TUT', 'DGD']);
        const sections: Section[] = Array.from({ length: sectionCount }, (_, s) => {
          const delivery = rng.weighted<DeliveryMode>([
            ['in-person', 60],
            ['online', 20],
            ['hybrid', 20],
          ]);
          const sectionCode = `${groupId}${c}${s}`;
          return {
            id: `${code}-${sectionCode}`,
            code: sectionCode,
            kind,
            instructorIds: rng.sample(
              INSTRUCTOR_POOL,
              rng.weighted([
                [0, 20],
                [1, 60],
                [2, 20],
              ] as const),
            ),
            language: rng.weighted<Language>([
              ['en', 45],
              ['fr', 35],
              ['bilingual', 20],
            ]),
            delivery,
            meetings: Array.from({ length: meetingCount(rng, size.maxMeetingsPerSection) }, () =>
              meeting(rng, slots, delivery),
            ),
            availability: availability(rng, harsh),
          };
        });
        return { kind, sections };
      }),
    };
  });
  return {
    code,
    title: `Course ${code}`,
    credits: 3,
    faculty: 'Synthetic',
    department: 'Synthetic',
    sectionGroups: groups,
  };
}

function constraints(
  rng: Rng,
  sectionIds: readonly string[],
  slots: readonly Slot[],
  harsh: boolean,
): HardConstraints {
  // Relaxed problems still get every kind of constraint, just rarely, so most of them stay feasible.
  const often = (p: number): boolean => rng.chance(harsh ? p : p * 0.3);
  const blockedTimes: TimeBlock[] = [];
  if (often(0.3)) {
    for (let i = rng.int(1, 2); i > 0; i--) {
      // Half of the blocks reuse a meeting's exact slot or abut it, to hit the strict-overlap boundary.
      if (slots.length > 0 && rng.chance(0.5)) {
        const s = rng.pick(slots);
        blockedTimes.push(rng.chance(0.5) ? s : { day: s.day, start: s.end, end: s.end + 60 });
      } else {
        const start = DAY_START + 30 * rng.int(0, 24);
        blockedTimes.push({
          day: rng.int(0, 4) as DayOfWeek,
          start,
          end: start + rng.pick([30, 60, 90, 120]),
        });
      }
    }
  }
  const excludedSectionIds = often(0.2) ? rng.sample(sectionIds, rng.int(1, 3)) : [];
  // An ID that belongs to no requested course must be ignored.
  if (rng.chance(0.03)) excludedSectionIds.push('ZZZ9999-A00');
  return {
    excludedSectionIds,
    blockedTimes,
    requiredDaysOff: often(0.2) ? [(rng.chance(0.85) ? rng.int(0, 4) : rng.int(5, 6)) as DayOfWeek] : [],
    earliestStart: often(0.2)
      ? rng.chance(0.5) && slots.length > 0
        ? rng.pick(slots).start
        : rng.pick([480, 510, 540, 570, 600])
      : null,
    latestEnd: often(0.2)
      ? rng.chance(0.5) && slots.length > 0
        ? rng.pick(slots).end
        : rng.pick([1020, 1080, 1140, 1200, 1260])
      : null,
    availabilityMode: rng.weighted([
      ['open-only', 35],
      ['include-full', 65],
    ] as const),
  };
}

function preferences(rng: Rng, sectionIds: readonly string[], slots: readonly Slot[]): RankingPreferences {
  // About one problem in eight has nothing to rank by, to exercise the inactive-ranking path.
  const nothing = rng.chance(0.12);
  const on = (p: number): boolean => !nothing && rng.chance(p);
  const preferredSectionIds = on(0.45) ? rng.sample(sectionIds, rng.int(1, 4)) : [];
  if (preferredSectionIds.length > 0 && rng.chance(0.1)) preferredSectionIds.push('ZZZ9999-A00');
  // Half of the time targets sit exactly on a meeting boundary, to hit the strict comparisons.
  const boundary = slots.length > 0 && rng.chance(0.5);
  return {
    goals: { fewerDays: on(0.5), compactDays: on(0.5) },
    preferredStart: on(0.5)
      ? boundary
        ? rng.pick(slots).start
        : rng.pick([480, 510, 540, 570, 600, 630, 660])
      : null,
    preferredEnd: on(0.5)
      ? boundary
        ? rng.pick(slots).end
        : rng.pick([900, 960, 1020, 1080, 1140, 1200, 1260])
      : null,
    // Duplicates are allowed on purpose: a day listed twice counts once.
    preferredDaysOff: on(0.35) ? Array.from({ length: rng.int(1, 3) }, () => rng.int(0, 5) as DayOfWeek) : [],
    preferredSectionIds,
  };
}

/** Lists the last component of the first group in every other group too, as the same sections. */
function withSharedComponent(course: Course): Course {
  const [lead, ...others] = course.sectionGroups;
  const shared = lead?.components[lead.components.length - 1];
  if (!lead || !shared || lead.components.length < 2 || shared.sections.length > 2 || others.length === 0) {
    return course;
  }
  return {
    ...course,
    sectionGroups: [lead, ...others.map((g) => ({ ...g, components: [...g.components, shared] }))],
  };
}

export function randomProblem(seed: number, size: Partial<RandomProblemSize> = {}): ScheduleProblem {
  const rng = new Rng(seed);
  const resolved = { ...DEFAULT_RANDOM_PROBLEM_SIZE, ...size };
  const courseCount = size.courses ?? rng.int(1, 5);
  const shapes = problemShapes(rng, courseCount, resolved);
  // About half the problems are harsh (dense collisions, scarce seats, many constraints) and usually infeasible
  // or nearly so; the relaxed half keeps enough valid schedules to exercise ranking and listing.
  const harsh = rng.chance(0.5);
  const slots = new SlotPool(rng, harsh ? 0.35 : 0.2);
  const usedCodes = new Set<string>();
  const built = shapes.map((shape) =>
    buildCourse(rng, slots, courseCode(rng, usedCodes), shape, resolved, harsh),
  );
  // In about a third of problems the first course has a component shared by all of its groups
  // (real data has labs that are open to every lecture group). Only one course, and only a small
  // component, so the number of combinations at most doubles.
  const share = rng.chance(0.35);
  const courses = built.map((course, i) => (i === 0 && share ? withSharedComponent(course) : course));
  const sectionIds = courses.flatMap((c) =>
    c.sectionGroups.flatMap((g) => g.components.flatMap((comp) => comp.sections.map((s) => s.id))),
  );
  return {
    term: TERM,
    courses,
    constraints: constraints(rng, sectionIds, slots.all(), harsh),
    preferences: preferences(rng, sectionIds, slots.all()),
    topK: rng.pick([1, 3, 10, 50]),
    maxListed: rng.pick([1, 4, 25, 1000]),
  };
}
