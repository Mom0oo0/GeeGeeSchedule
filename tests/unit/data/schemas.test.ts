import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { Course, Instructor, Meeting, Section, Term } from '@/engine/types';
import { generateDemoDataset, generateDemoManifest } from '@/data/mocks';
import { LIMITS, parseManifest, parseTermDataset } from '@/data/schemas';
import type { courseSchema, instructorSchema, termSchema } from '@/data/schemas';

// ---------------------------------------------------------------------------------------------
// Compile-time drift guard: parsed output must be assignable to the engine types. If a schema
// and src/engine/types/model.ts diverge, `tsc -b` fails on these lines.
type Assignable<A, B> = [A] extends [B] ? true : false;
const driftGuard: readonly [
  Assignable<z.output<typeof courseSchema>, Course>,
  Assignable<z.output<typeof instructorSchema>, Instructor>,
  Assignable<z.output<typeof termSchema>, Term>,
] = [true, true, true];

it('parsed schema types are assignable to engine types', () => {
  expect(driftGuard).toEqual([true, true, true]);
});
// ---------------------------------------------------------------------------------------------

/** Plain JSON copy, as the app would receive it over the network. */
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value)) as unknown;

function meeting(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: 'timed', day: 0, start: 600, end: 680, weekPattern: 'every', ...overrides };
}

function section(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    code: id.split('-')[1] ?? 'A00',
    kind: 'LEC',
    instructorIds: ['inst-1'],
    language: 'en',
    delivery: 'in-person',
    meetings: [meeting()],
    availability: {
      status: 'open',
      capacity: 100,
      enrolled: 50,
      waitlistCapacity: null,
      waitlistSize: null,
      reservedSeats: null,
      restrictions: [],
      updatedAt: '2026-11-29T12:00:00Z',
    },
    ...overrides,
  };
}

interface Fixture {
  schemaVersion: unknown;
  term: Record<string, unknown>;
  generatedAt: string;
  synthetic: boolean;
  courses: {
    code: string;
    title: string;
    sectionGroups: { id: string; components: { kind: string; sections: Record<string, unknown>[] }[] }[];
    [key: string]: unknown;
  }[];
  instructors: Record<string, unknown>[];
}

/** Smallest valid term file; each rejection test breaks exactly one thing. */
function validDataset(): Fixture {
  return {
    schemaVersion: 1,
    term: { id: '2026-fall', name: 'Fall 2026', startDate: '2026-09-09', endDate: '2026-12-09' },
    generatedAt: '2026-11-29T12:00:00Z',
    synthetic: true,
    courses: [
      {
        code: 'CSI2110',
        title: 'Data Structures and Algorithms',
        credits: 3,
        faculty: 'Faculty of Engineering',
        department: 'EECS',
        sectionGroups: [
          {
            id: 'A',
            components: [
              { kind: 'LEC', sections: [section('CSI2110-A00')] },
              { kind: 'LAB', sections: [section('CSI2110-A01', { kind: 'LAB', instructorIds: [] })] },
            ],
          },
        ],
      },
    ],
    instructors: [{ id: 'inst-1', name: 'Test Person', rating: null }],
  };
}

function firstCourse(d: Fixture) {
  return d.courses[0]!;
}
function lecture(d: Fixture) {
  return firstCourse(d).sectionGroups[0]!.components[0]!;
}

function validManifest(): Record<string, unknown> & { terms: Record<string, unknown>[] } {
  return {
    schemaVersion: 1,
    generatedAt: '2026-11-29T12:00:00Z',
    synthetic: true,
    provenance: { source: 'synthetic' },
    terms: [
      {
        id: '2026-fall',
        name: 'Fall 2026',
        startDate: '2026-09-09',
        endDate: '2026-12-09',
        file: 'terms/2026-fall.json',
      },
    ],
  };
}

function expectRejected(json: unknown, fragment: RegExp) {
  const result = parseTermDataset(json);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(fragment);
}

describe('termDatasetSchema accepts', () => {
  it('the minimal fixture', () => {
    expect(parseTermDataset(validDataset())).toMatchObject({ ok: true });
  });

  it.each(['2026-fall', '2027-winter'] as const)('the generated %s demo dataset', (termId) => {
    const result = parseTermDataset(asJson(generateDemoDataset(termId)));
    if (!result.ok) throw new Error(result.error);
    // Parsed values are usable as engine types (runtime half of the drift guard above).
    const course: Course = result.data.courses[0]!;
    const term: Term = result.data.term;
    const instructor: Instructor = result.data.instructors[0]!;
    expect(course.code).toMatch(/^[A-Z]{3}\d{4}$/);
    expect(term.id).toBe(termId);
    expect(instructor.id).toBeTruthy();
  });

  it('omits absent optional fields instead of writing undefined', () => {
    const result = parseTermDataset(validDataset());
    if (!result.ok) throw new Error(result.error);
    const course = result.data.courses[0]!;
    const m: Meeting = course.sectionGroups[0]!.components[0]!.sections[0]!.meetings[0]!;
    expect('description' in course).toBe(false);
    expect(Object.keys(m)).not.toContain('location');
    expect(Object.keys(m)).not.toContain('startDate');
  });
});

describe('termDatasetSchema rejects', () => {
  it('a time outside 0–1440', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [meeting({ start: 1400, end: 1500 })];
    expectRejected(d, /meetings\[0\]\.end/);
  });

  it('a non-integer time', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [meeting({ start: 600.5 })];
    expectRejected(d, /meetings\[0\]\.start/);
  });

  it('start equal to end', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [meeting({ start: 600, end: 600 })];
    expectRejected(d, /start must be before its end/);
  });

  it('a day outside 0–6', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [meeting({ day: 7 })];
    expectRejected(d, /meetings\[0\]\.day/);
  });

  it('an impossible calendar date', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [meeting({ startDate: '2026-02-30' })];
    expectRejected(d, /Not a real calendar date/);
  });

  it('a meeting startDate after its endDate', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [meeting({ startDate: '2026-10-10', endDate: '2026-10-01' })];
    expectRejected(d, /startDate must not be after endDate/);
  });

  it('a term whose start is after its end', () => {
    const d = validDataset();
    d.term.startDate = '2026-12-31';
    expectRejected(d, /term\.endDate/);
  });

  it('an unknown instructor reference', () => {
    const d = validDataset();
    lecture(d).sections[0]!.instructorIds = ['inst-404'];
    expectRejected(d, /Unknown instructor inst-404/);
  });

  it('a duplicate section ID across courses', () => {
    const d = validDataset();
    const copy = structuredClone(firstCourse(d));
    copy.code = 'CSI2510';
    d.courses.push(copy);
    expectRejected(d, /Duplicate section ID CSI2110-A00/);
  });

  it('the same section twice in one group', () => {
    const d = validDataset();
    const group = firstCourse(d).sectionGroups[0]!;
    group.components.push(structuredClone(group.components[0]!));
    expectRejected(d, /Duplicate section ID/);
  });

  it('a duplicate course code', () => {
    const d = validDataset();
    const copy = structuredClone(firstCourse(d));
    for (const s of copy.sectionGroups[0]!.components.flatMap((c) => c.sections)) s.id = `X-${String(s.id)}`;
    d.courses.push(copy);
    expectRejected(d, /Duplicate course CSI2110/);
  });

  it('a section whose kind differs from its component', () => {
    const d = validDataset();
    lecture(d).sections[0]!.kind = 'TUT';
    expectRejected(d, /does not match its component kind LEC/);
  });

  it('a malformed course code', () => {
    const d = validDataset();
    firstCourse(d).code = 'CSI 2110';
    expectRejected(d, /courses\[0\]\.code/);
  });

  it('a title over 200 characters', () => {
    const d = validDataset();
    firstCourse(d).title = 'x'.repeat(201);
    expectRejected(d, /courses\[0\]\.title/);
  });

  it('more than 50 restrictions', () => {
    const d = validDataset();
    const availability = lecture(d).sections[0]!.availability as Record<string, unknown>;
    availability.restrictions = Array.from({ length: 51 }, () => 'Reserved');
    expectRejected(d, /restrictions/);
  });

  it('more than 60 sections in a component', () => {
    const d = validDataset();
    lecture(d).sections = Array.from({ length: 61 }, (_, i) =>
      section(`CSI2110-A${String(i).padStart(2, '0')}`),
    );
    expectRejected(d, /components\[0\]\.sections/);
  });

  it('more meetings in a section than the limit allows', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = Array.from({ length: LIMITS.meetingsPerSection + 1 }, () => meeting());
    expectRejected(d, /meetings/);
  });

  it('a course without section groups', () => {
    const d = validDataset();
    firstCourse(d).sectionGroups = [];
    expectRejected(d, /sectionGroups/);
  });

  it('a section without meetings', () => {
    const d = validDataset();
    lecture(d).sections[0]!.meetings = [];
    expectRejected(d, /meetings/);
  });

  it('a negative or fractional count', () => {
    const d = validDataset();
    (lecture(d).sections[0]!.availability as Record<string, unknown>).enrolled = -1;
    expectRejected(d, /availability\.enrolled/);
  });

  it('a rating outside 1–5', () => {
    const d = validDataset();
    d.instructors[0]!.rating = {
      overall: 5.5,
      reviewCount: 3,
      difficulty: null,
      sourceUrl: null,
      updatedAt: '2026-11-29T12:00:00Z',
    };
    expectRejected(d, /rating\.overall/);
  });

  it('a non-https rating source URL', () => {
    const d = validDataset();
    d.instructors[0]!.rating = {
      overall: 4,
      reviewCount: 3,
      difficulty: null,
      sourceUrl: 'javascript:alert(1)',
      updatedAt: '2026-11-29T12:00:00Z',
    };
    expectRejected(d, /https/);
  });

  it('a non-https grades link', () => {
    const d = validDataset();
    firstCourse(d).gradesUrl = 'javascript:alert(1)';
    expectRejected(d, /https/);
  });

  it('the wrong schemaVersion', () => {
    const d = validDataset();
    d.schemaVersion = 2;
    expectRejected(d, /schemaVersion/);
  });

  it('non-object input without throwing', () => {
    for (const input of [null, undefined, 'text', 42, [], {}]) {
      expect(parseTermDataset(input).ok).toBe(false);
    }
    const hostile = {};
    Object.defineProperty(hostile, 'schemaVersion', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    expect(parseTermDataset(hostile).ok).toBe(false);
  });

  it('with a short error that names the first issues and counts the rest', () => {
    const d = validDataset();
    d.schemaVersion = 9;
    d.generatedAt = 'yesterday';
    d.synthetic = 'yes' as unknown as boolean;
    firstCourse(d).code = 'bad';
    const result = parseTermDataset(d);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/^schemaVersion: /);
      expect(result.error).toMatch(/\(and \d+ more\)$/);
    }
  });
});

describe('manifestSchema', () => {
  it('accepts the generated manifest', () => {
    expect(parseManifest(asJson(generateDemoManifest()))).toMatchObject({ ok: true });
  });

  it.each([
    '../secrets.json',
    'https://example.com/terms/x.json',
    'terms/../../x.json',
    'terms/Fall.json',
    '/terms/a.json',
  ])('rejects the term file path %s', (file) => {
    const m = validManifest();
    m.terms[0]!.file = file;
    const result = parseManifest(m);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/terms\[0\]\.file/);
  });

  it('rejects the wrong schemaVersion', () => {
    const m = validManifest();
    m.schemaVersion = 0;
    expect(parseManifest(m).ok).toBe(false);
  });

  it('rejects duplicate term IDs', () => {
    const m = validManifest();
    m.terms.push({ ...m.terms[0]! });
    const result = parseManifest(m);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Duplicate term 2026-fall/);
  });
});

// Keep the Section import meaningful: the fixture's sections must be valid engine sections once parsed.
it('parsed fixture sections are engine sections', () => {
  const result = parseTermDataset(validDataset());
  if (!result.ok) throw new Error(result.error);
  const s: Section = result.data.courses[0]!.sectionGroups[0]!.components[1]!.sections[0]!;
  expect(s.kind).toBe('LAB');
});
