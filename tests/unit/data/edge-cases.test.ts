import { describe, expect, it } from 'vitest';
import type { Course, Meeting, Section, TimedMeeting } from '@/engine/types';
import {
  DEMO_TERM_IDS,
  FEATURED_INSTRUCTORS,
  generateDemoDataset,
  SNAPSHOT_AT,
  type DemoTermId,
} from '@/data/mocks';
import { courseOptions } from './feasibility';

/**
 * The edge cases promised in src/data/mocks/demo.ts, verified by searching the data rather
 * than trusting the comment. Each test finds every course matching a property, then checks the
 * documented course is among the matches.
 */

const sectionsOf = (c: Course): Section[] =>
  c.sectionGroups.flatMap((g) => g.components.flatMap((k) => k.sections));
const meetingsOf = (c: Course): Meeting[] => sectionsOf(c).flatMap((s) => s.meetings);
const timedOf = (c: Course): TimedMeeting[] =>
  meetingsOf(c).filter((m): m is TimedMeeting => m.type === 'timed');

function matching(termId: DemoTermId, predicate: (c: Course) => boolean): string[] {
  return generateDemoDataset(termId)
    .courses.filter(predicate)
    .map((c) => c.code);
}

const seasonal = (fall: string, winter: string) => (id: DemoTermId) => (id === '2026-fall' ? fall : winter);

describe.each(DEMO_TERM_IDS)('demo edge cases in %s', (termId) => {
  const dataset = generateDemoDataset(termId);
  const allSections = dataset.courses.flatMap(sectionsOf);

  it('online (synchronous) and hybrid sections: ADM1300', () => {
    const online = matching(termId, (c) =>
      sectionsOf(c).some(
        (s) =>
          s.delivery === 'online' &&
          s.meetings.some((m) => m.type === 'timed') &&
          s.meetings.every((m) => m.type !== 'timed' || m.location === undefined),
      ),
    );
    const hybrid = matching(termId, (c) =>
      sectionsOf(c).some(
        (s) =>
          s.delivery === 'hybrid' &&
          s.meetings.some((m) => m.type === 'timed' && m.location !== undefined) &&
          s.meetings.some((m) => m.type !== 'timed' || m.location === undefined),
      ),
    );
    expect(online).toContain('ADM1300');
    expect(hybrid).toContain('ADM1300');
  });

  it('asynchronous-only course: HSS1100', () => {
    expect(matching(termId, (c) => meetingsOf(c).every((m) => m.type === 'async'))).toContain('HSS1100');
  });

  it('TBA meeting times: CSI4900', () => {
    expect(matching(termId, (c) => meetingsOf(c).some((m) => m.type === 'tba'))).toContain('CSI4900');
  });

  it('alternating-week labs: PHY1121 / PHY1122', () => {
    const alternating = matching(termId, (c) => {
      const labs = sectionsOf(c)
        .filter((s) => s.kind === 'LAB')
        .flatMap((s) => s.meetings);
      const patterns = new Set(labs.map((m) => (m.type === 'timed' ? m.weekPattern : null)));
      return patterns.has('odd') && patterns.has('even');
    });
    expect(alternating).toContain(seasonal('PHY1121', 'PHY1122')(termId));
  });

  it('half-term section limited to the first six weeks: PHI1101', () => {
    const { startDate, endDate } = dataset.term;
    const halfTerm = matching(termId, (c) =>
      timedOf(c).some((m) => m.startDate === startDate && m.endDate !== undefined && m.endDate < endDate),
    );
    expect(halfTerm).toContain('PHI1101');
    const phi = dataset.courses.find((c) => c.code === 'PHI1101')!;
    const limited = timedOf(phi).find((m) => m.endDate !== undefined)!;
    const days = (Date.parse(limited.endDate!) - Date.parse(startDate)) / 86_400_000 + 1;
    expect(days).toBe(42);
  });

  it('exactly one course has no feasible combination, and it is BIO1130', () => {
    expect(matching(termId, (c) => courseOptions(c, dataset.term).length === 0)).toEqual(['BIO1130']);
  });

  it('Friday-only course: ENG1112', () => {
    expect(matching(termId, (c) => timedOf(c).length > 0 && timedOf(c).every((m) => m.day === 4))).toContain(
      'ENG1112',
    );
  });

  it('Saturday and evening sections: PSY1101 / PSY1102', () => {
    const psy = seasonal('PSY1101', 'PSY1102')(termId);
    expect(matching(termId, (c) => timedOf(c).some((m) => m.day === 5))).toContain(psy);
    expect(matching(termId, (c) => timedOf(c).some((m) => m.start >= 19 * 60))).toContain(psy);
  });

  it('a section with two different instructors: SEG2105-A00', () => {
    const coTaught = allSections.filter((s) => new Set(s.instructorIds).size >= 2).map((s) => s.id);
    expect(coTaught).toContain('SEG2105-A00');
  });

  it('bilingual sections and a second campus', () => {
    expect(allSections.some((s) => s.language === 'bilingual')).toBe(true);
    const altaVista = matching(termId, (c) => timedOf(c).some((m) => m.location?.building === 'RGN'));
    expect(altaVista).toContain('HSS1101');
  });

  it('English/French twins with French titles', () => {
    const codes = new Set(dataset.courses.map((c) => c.code));
    const twins = dataset.courses.filter((c) => {
      const second = Number(c.code[4]);
      const english = `${c.code.slice(0, 4)}${second - 4}${c.code.slice(5)}`;
      return (
        second >= 5 && second <= 8 && codes.has(english) && sectionsOf(c).every((s) => s.language === 'fr')
      );
    });
    expect(twins.length).toBeGreaterThanOrEqual(5);
  });

  it('every availability status, waitlist counts, reservations and null counts', () => {
    const statuses = new Set(allSections.map((s) => s.availability.status));
    expect([...statuses].sort()).toEqual(['cancelled', 'closed', 'open', 'unknown', 'waitlist']);
    const waitlisted = allSections.filter((s) => s.availability.status === 'waitlist');
    expect(
      waitlisted.every(
        (s) => (s.availability.waitlistSize ?? 0) > 0 && s.availability.waitlistCapacity !== null,
      ),
    ).toBe(true);
    const reserved = allSections.filter((s) => s.availability.reservedSeats !== null);
    expect(
      reserved.some((s) => s.availability.restrictions.some((r) => r.includes('Software Engineering'))),
    ).toBe(true);
    expect(allSections.some((s) => s.availability.enrolled === null)).toBe(true);
    expect(allSections.every((s) => s.availability.updatedAt === SNAPSHOT_AT)).toBe(true);
  });

  it('sections with no instructor (TBA)', () => {
    expect(allSections.some((s) => s.instructorIds.length === 0 && s.kind === 'LEC')).toBe(true);
  });
});

describe('instructor ratings', () => {
  const { instructors, courses } = generateDemoDataset('2026-fall');
  const byId = new Map(instructors.map((i) => [i.id, i]));

  it('has about a quarter unrated and no third-party links', () => {
    const unrated = instructors.filter((i) => i.rating === null).length / instructors.length;
    expect(unrated).toBeGreaterThan(0.18);
    expect(unrated).toBeLessThan(0.32);
    expect(instructors.every((i) => i.rating === null || i.rating.sourceUrl === null)).toBe(true);
    expect(instructors.some((i) => i.rating !== null && i.rating.difficulty === null)).toBe(true);
  });

  it('includes the deliberate confidence cases', () => {
    const ratings = instructors.flatMap((i) => (i.rating === null ? [] : [i.rating]));
    expect(ratings.some((r) => r.overall === 5 && r.reviewCount === 1)).toBe(true);
    expect(ratings.filter((r) => r.overall === 4.5 && r.reviewCount >= 90).length).toBeGreaterThanOrEqual(3);
    expect(ratings.some((r) => r.overall <= 2.5 && r.reviewCount >= 200)).toBe(true);
  });

  it('places the featured instructors on the documented courses', () => {
    const lecturersOf = (code: string) =>
      sectionsOf(courses.find((c) => c.code === code)!)
        .filter((s) => s.kind === 'LEC')
        .flatMap((s) => s.instructorIds);
    expect(lecturersOf('CSI2110')).toEqual(
      expect.arrayContaining([
        FEATURED_INSTRUCTORS.singlePerfectReview,
        FEATURED_INSTRUCTORS.manyReviewsHigh,
      ]),
    );
    expect(lecturersOf('CSI2101')).toContain(FEATURED_INSTRUCTORS.manyReviewsLow);
    expect(byId.get(FEATURED_INSTRUCTORS.unrated)?.rating).toBeNull();
  });

  it('has unique names', () => {
    expect(new Set(instructors.map((i) => i.name)).size).toBe(instructors.length);
  });
});
