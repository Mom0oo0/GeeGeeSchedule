import { describe, expect, it } from 'vitest';
import { isStatusAdmissible, sectionRejectionReason } from '@/engine/constraints/admissibility';
import type { AvailabilityMode, AvailabilityStatus, HardConstraints } from '@/engine/types';
import { OPEN_CONSTRAINTS, section, timed } from '../../support/builders';

const reject = (s: ReturnType<typeof section>, c: Partial<HardConstraints>) => {
  const constraints = { ...OPEN_CONSTRAINTS, ...c };
  return sectionRejectionReason(
    s,
    constraints,
    new Set(constraints.excludedSectionIds),
    new Set(constraints.excludedInstructorIds),
  );
};

describe('isStatusAdmissible', () => {
  const table: [AvailabilityStatus, AvailabilityMode, boolean, boolean][] = [
    ['open', 'open-only', false, true],
    ['waitlist', 'open-only', false, false],
    ['waitlist', 'allow-waitlist', false, true],
    ['closed', 'allow-waitlist', true, false],
    ['closed', 'planning', false, true],
    ['unknown', 'open-only', false, false],
    ['unknown', 'open-only', true, true],
    ['unknown', 'allow-waitlist', true, true],
    ['unknown', 'planning', false, true],
    ['cancelled', 'planning', true, false],
  ];
  it.each(table)('%s in %s (allowUnknown=%s) → %s', (status, mode, allowUnknown, expected) => {
    expect(isStatusAdmissible(status, mode, allowUnknown)).toBe(expected);
  });
});

describe('sectionRejectionReason', () => {
  const lec = section({ id: 'X-A00', meetings: [timed(0, '10:00', '11:20')], instructorIds: ['p1'] });

  it('accepts a plain open section', () => {
    expect(reject(lec, {})).toBeNull();
  });

  it('rejects cancelled sections in every mode', () => {
    expect(
      reject(section({ ...lec, availability: { status: 'cancelled' } }), { availabilityMode: 'planning' }),
    ).toBe('cancelled');
  });

  it('rejects excluded sections and excluded instructors', () => {
    expect(reject(lec, { excludedSectionIds: ['X-A00'] })).toBe('excluded');
    expect(reject(lec, { excludedInstructorIds: ['p1'] })).toBe('excludedInstructor');
  });

  it('applies the waitlist length limit and rejects unknown sizes when a limit is set', () => {
    const wl = (size: number | null) =>
      section({ ...lec, availability: { status: 'waitlist', waitlistSize: size } });
    expect(reject(wl(5), { availabilityMode: 'allow-waitlist', maxWaitlistSize: 5 })).toBeNull();
    expect(reject(wl(6), { availabilityMode: 'allow-waitlist', maxWaitlistSize: 5 })).toBe('waitlistTooLong');
    expect(reject(wl(null), { availabilityMode: 'allow-waitlist', maxWaitlistSize: 5 })).toBe(
      'waitlistTooLong',
    );
    expect(reject(wl(null), { availabilityMode: 'allow-waitlist', maxWaitlistSize: null })).toBeNull();
  });

  it('lets bilingual sections satisfy any language filter', () => {
    expect(reject(section({ ...lec, language: 'fr' }), { languages: ['en'] })).toBe('language');
    expect(reject(section({ ...lec, language: 'bilingual' }), { languages: ['fr'] })).toBeNull();
  });

  it('filters delivery modes', () => {
    expect(reject(section({ ...lec, delivery: 'online' }), { deliveryModes: ['in-person', 'hybrid'] })).toBe(
      'delivery',
    );
  });

  it('rejects TBA meetings only when TBA is not allowed', () => {
    const tba = section({ ...lec, meetings: [{ type: 'tba' }] });
    expect(reject(tba, { allowTba: false })).toBe('tba');
    expect(reject(tba, { allowTba: true })).toBeNull();
  });

  it('applies blocked times with half-open intervals', () => {
    expect(reject(lec, { blockedTimes: [{ day: 0, start: 11 * 60 + 20, end: 13 * 60 }] })).toBeNull();
    expect(reject(lec, { blockedTimes: [{ day: 0, start: 11 * 60, end: 13 * 60 }] })).toBe('blockedTime');
  });

  it('applies required days off and the earliest/latest window', () => {
    expect(reject(lec, { requiredDaysOff: [0] })).toBe('dayOff');
    expect(reject(lec, { earliestStart: 10 * 60 })).toBeNull();
    expect(reject(lec, { earliestStart: 10 * 60 + 1 })).toBe('tooEarly');
    expect(reject(lec, { latestEnd: 11 * 60 + 20 })).toBeNull();
    expect(reject(lec, { latestEnd: 11 * 60 })).toBe('tooLate');
  });

  it('never rejects async meetings on time grounds', () => {
    const online = section({ id: 'X-W00', meetings: [{ type: 'async' }], delivery: 'online' });
    expect(reject(online, { requiredDaysOff: [0, 1, 2, 3, 4], earliestStart: 1000 })).toBeNull();
  });
});
