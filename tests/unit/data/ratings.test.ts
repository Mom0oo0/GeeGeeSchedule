import { describe, expect, it } from 'vitest';
import { parseTermDataset } from '@/data/schemas';
import type { TermDatasetJson } from '@/data/schemas/termDataset';
import { applyGradeLinks, parseGradeCourseList } from '@/data/uottawa/grades';
import {
  applyRatings,
  differOnlyByMiddleNames,
  matchRatings,
  nameKey,
  parseRatingsPage,
  RATINGS_SCHOOL,
  ratingsRequestBody,
  type RatedProfile,
} from '@/data/uottawa/ratings';

let nextId = 1;
const profile = (firstName: string, lastName: string, rating = 4.2, reviewCount = 12): RatedProfile => ({
  id: nextId++,
  firstName,
  lastName,
  rating,
  reviewCount,
});
const people = (...names: string[]) => names.map((name, i) => ({ id: `i-${i}`, name }));
const matchedNames = (names: string[], profiles: RatedProfile[]) =>
  matchRatings(people(...names), profiles).matches.map((m) => [
    m.instructorName,
    `${m.profile.firstName} ${m.profile.lastName}`,
  ]);

describe('nameKey', () => {
  it('ignores accents, case, punctuation, hyphens and initials', () => {
    expect(nameKey('Éric J. Côté-Roy')).toBe('eric cote roy');
    expect(nameKey('ERIC  COTE ROY')).toBe('eric cote roy');
    expect(nameKey("Sean O'Neil")).toBe('sean neil');
    expect(nameKey('Aline BÉRUBÉ')).toBe(nameKey('Aline Bérubé'));
  });
});

describe('differOnlyByMiddleNames', () => {
  it('accepts a name with extra middle names', () => {
    expect(differOnlyByMiddleNames('Peter Jason Novak', 'Peter Novak')).toBe(true);
    expect(differOnlyByMiddleNames('Lena St Pierre', 'Lena Maria Rose St Pierre')).toBe(true);
  });

  it('keeps hyphenated names whole', () => {
    expect(differOnlyByMiddleNames('Marie Tremblay', 'Marie-Josée Tremblay')).toBe(false);
    expect(differOnlyByMiddleNames('Jean Roy', 'Jean Côté-Roy')).toBe(false);
  });

  it('rejects a different first or last name, and identical names', () => {
    expect(differOnlyByMiddleNames('Wei Li', 'Wei Min Liu')).toBe(false);
    expect(differOnlyByMiddleNames('Ann Marie Lee', 'Mary Lee')).toBe(false);
    expect(differOnlyByMiddleNames('Paul Martin', 'Paul Martin')).toBe(false);
    expect(differOnlyByMiddleNames('Cher', 'Cher Ann Lloyd')).toBe(false);
  });
});

describe('matchRatings', () => {
  it('matches the same name written differently', () => {
    expect(
      matchedNames(['Ana SILVA', 'Éric Côté-Roy'], [profile('Ana', 'Silva'), profile('Eric', 'Cote Roy')]),
    ).toEqual([
      ['Ana SILVA', 'Ana Silva'],
      ['Éric Côté-Roy', 'Eric Cote Roy'],
    ]);
  });

  it('gives no rating when two rated profiles share the name', () => {
    const { matches, report } = matchRatings(people('David Smith'), [
      profile('David', 'Smith'),
      profile('David', 'Smith'),
    ]);
    expect(matches).toEqual([]);
    expect(report).toMatchObject({ matched: 0, ambiguous: 1, notFound: 0 });
  });

  it('never matches a name that is only close', () => {
    const { matches, report } = matchRatings(people('Wei Li', 'Jon Snow'), [
      profile('Wei', 'Liu'),
      profile('John', 'Snow'),
    ]);
    expect(matches).toEqual([]);
    expect(report.notFound).toBe(2);
  });

  it('falls back to ignoring middle names only when one profile and one person fit', () => {
    expect(matchedNames(['Peter Jason Novak'], [profile('Peter', 'Novak')])).toEqual([
      ['Peter Jason Novak', 'Peter Novak'],
    ]);
    // Two profiles fit the instructor.
    expect(
      matchedNames(['Maria Lopez'], [profile('Maria Elena', 'Lopez'), profile('Maria Jose', 'Lopez')]),
    ).toEqual([]);
    // Two different instructors fit the profile.
    const two = matchRatings(people('Maria Elena Lopez', 'Maria Jose Lopez'), [profile('Maria', 'Lopez')]);
    expect(two.matches).toEqual([]);
    expect(two.report.ambiguous).toBe(2);
  });

  it('prefers the exact name over a middle-name candidate', () => {
    expect(
      matchedNames(['Maria Lopez'], [profile('Maria', 'Lopez'), profile('Maria Elena', 'Lopez')]),
    ).toEqual([['Maria Lopez', 'Maria Lopez']]);
  });

  it('rates the same person entered twice', () => {
    const { matches, report } = matchRatings(people('Aline BÉRUBÉ', 'Aline Bérubé'), [
      profile('Aline', 'Berube'),
    ]);
    expect(matches).toHaveLength(2);
    expect(report).toEqual({ matched: 2, matchedByMiddleNames: 0, ambiguous: 0, notFound: 0 });
  });
});

const page = (nodes: unknown[], hasNextPage = false, resultCount = nodes.length) => ({
  data: {
    search: {
      teachers: {
        resultCount,
        pageInfo: { hasNextPage, endCursor: hasNextPage ? 'cursor-1' : null },
        edges: nodes.map((node) => ({ node })),
      },
    },
  },
});
const node = (over: Record<string, unknown> = {}) => ({
  legacyId: 7,
  firstName: 'Ann',
  lastName: 'Example',
  avgRating: 4.5,
  numRatings: 16,
  school: { legacyId: RATINGS_SCHOOL },
  ...over,
});

describe('parseRatingsPage', () => {
  it('reads profiles, the total and where the next page starts', () => {
    const parsed = parseRatingsPage(page([node(), node({ legacyId: 8 })], true, 4715));
    expect(parsed).toEqual({
      ok: true,
      profiles: [
        { id: 7, firstName: 'Ann', lastName: 'Example', rating: 4.5, reviewCount: 16 },
        { id: 8, firstName: 'Ann', lastName: 'Example', rating: 4.5, reviewCount: 16 },
      ],
      listed: 2,
      total: 4715,
      next: 'cursor-1',
    });
  });

  it('drops profiles without reviews, with an impossible rating, or from another school', () => {
    const parsed = parseRatingsPage(
      page([
        node({ numRatings: 0, avgRating: 0 }),
        node({ avgRating: 7 }),
        node({ school: { legacyId: 1 } }),
        node({ school: null }),
      ]),
    );
    expect(parsed).toMatchObject({ ok: true, profiles: [], listed: 4, next: null });
  });

  it('rejects anything that is not the expected answer', () => {
    expect(parseRatingsPage({ errors: [{ message: 'no' }] }).ok).toBe(false);
    expect(parseRatingsPage(page([node({ legacyId: 'seven' })])).ok).toBe(false);
    expect(parseRatingsPage('<html>').ok).toBe(false);
  });

  it('asks for the school by its number and continues from a cursor', () => {
    const body = JSON.parse(ratingsRequestBody('cursor-1')) as {
      variables: { query: { schoolID: string }; after: string; first: number };
    };
    expect(atob(body.variables.query.schoolID)).toBe(`School-${RATINGS_SCHOOL}`);
    expect(body.variables.after).toBe('cursor-1');
    expect(body.variables.first).toBeGreaterThan(0);
  });
});

const at = '2026-11-30T10:00:00.000Z';
const section = (id: string, instructorIds: string[]) => ({
  id,
  code: 'A00',
  kind: 'LEC',
  instructorIds,
  language: 'en' as const,
  delivery: 'unknown' as const,
  meetings: [
    { type: 'timed' as const, day: 0 as const, start: 600, end: 680, weekPattern: 'every' as const },
  ],
  availability: {
    status: 'open' as const,
    capacity: null,
    enrolled: null,
    waitlistCapacity: null,
    waitlistSize: null,
    reservedSeats: null,
    restrictions: [],
    updatedAt: at,
  },
});
const dataset: TermDatasetJson = {
  schemaVersion: 1,
  term: { id: '2026-fall', name: 'Fall 2026', startDate: '2026-09-09', endDate: '2026-12-09' },
  generatedAt: at,
  synthetic: false,
  courses: [
    {
      code: 'CSI2110',
      title: 'Data Structures and Algorithms',
      credits: null,
      sectionGroups: [
        { id: 'A', components: [{ kind: 'LEC', sections: [section('CSI2110-A00', ['i-ann'])] }] },
      ],
    },
    {
      code: 'CSI4999',
      title: 'A new course',
      credits: null,
      sectionGroups: [
        { id: 'A', components: [{ kind: 'LEC', sections: [section('CSI4999-A00', ['i-bob'])] }] },
      ],
    },
  ],
  instructors: [
    { id: 'i-ann', name: 'Ann Example', rating: null },
    { id: 'i-bob', name: 'Bob Unrated', rating: null },
  ],
};

describe('applyRatings', () => {
  it('adds the rating, review count and profile link, and leaves the others without one', () => {
    const rated = applyRatings(
      dataset,
      [{ id: 301, firstName: 'Ann', lastName: 'Example', rating: 4.5, reviewCount: 16 }],
      at,
    );
    expect(rated.dataset.instructors).toEqual([
      {
        id: 'i-ann',
        name: 'Ann Example',
        rating: {
          overall: 4.5,
          reviewCount: 16,
          difficulty: null,
          sourceUrl: 'https://www.ratemyprofessors.com/professor/301',
          updatedAt: at,
        },
      },
      { id: 'i-bob', name: 'Bob Unrated', rating: null },
    ]);
    expect(rated.report).toEqual({ matched: 1, matchedByMiddleNames: 0, ambiguous: 0, notFound: 1 });
    expect(parseTermDataset(JSON.parse(JSON.stringify(rated.dataset))).ok).toBe(true);
    expect(dataset.instructors[0]!.rating).toBeNull();
  });
});

describe('grade pages', () => {
  it('reads the list of course codes', () => {
    expect(parseGradeCourseList(['csi2110', ' MAT1341 ', ''])).toEqual(new Set(['csi2110', 'mat1341']));
    expect(parseGradeCourseList({ data: [] })).toBeNull();
    expect(parseGradeCourseList([1, 2])).toBeNull();
  });

  it('links only the courses that have a page', () => {
    const linked = applyGradeLinks(dataset, new Set(['csi2110']));
    expect(linked.linked).toBe(1);
    expect(linked.dataset.courses.map((c) => c.gradesUrl)).toEqual([
      'https://uo.grades.zone/course/csi2110',
      undefined,
    ]);
    expect(parseTermDataset(JSON.parse(JSON.stringify(linked.dataset))).ok).toBe(true);
  });
});
