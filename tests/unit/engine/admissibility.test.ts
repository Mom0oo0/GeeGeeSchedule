import { describe, expect, it } from 'vitest';
import { isStatusAdmissible, sectionRejectionReason } from '@/engine/constraints/admissibility';
import type { AvailabilityMode, AvailabilityStatus, HardConstraints } from '@/engine/types';
import { OPEN_CONSTRAINTS, section, timed } from '../../support/builders';

const reject = (s: ReturnType<typeof section>, c: Partial<HardConstraints>) => {
  const constraints = { ...OPEN_CONSTRAINTS, ...c };
  return sectionRejectionReason(s, constraints, new Set(constraints.excludedSectionIds));
};

describe('isStatusAdmissible', () => {
  const table: [AvailabilityStatus, AvailabilityMode, boolean][] = [
    ['open', 'open-only', true],
    ['open', 'include-full', true],
    ['waitlist', 'open-only', false],
    ['waitlist', 'include-full', true],
    ['closed', 'open-only', false],
    ['closed', 'include-full', true],
    ['unknown', 'open-only', true],
    ['unknown', 'include-full', true],
    ['cancelled', 'open-only', false],
    ['cancelled', 'include-full', false],
  ];
  it.each(table)('%s in %s → %s', (status, mode, expected) => {
    expect(isStatusAdmissible(status, mode)).toBe(expected);
  });
});

describe('sectionRejectionReason', () => {
  const lec = section({ id: 'X-A00', meetings: [timed(0, '10:00', '11:20')], instructorIds: ['p1'] });
  const withStatus = (status: AvailabilityStatus) => section({ ...lec, availability: { status } });

  it('accepts a plain open section', () => {
    expect(reject(lec, {})).toBeNull();
  });

  it('rejects cancelled sections in every mode', () => {
    expect(reject(withStatus('cancelled'), { availabilityMode: 'include-full' })).toBe('cancelled');
    expect(reject(withStatus('cancelled'), { availabilityMode: 'open-only' })).toBe('cancelled');
  });

  it('rejects sections the student removed', () => {
    expect(reject(lec, { excludedSectionIds: ['X-A00'] })).toBe('excluded');
    expect(reject(lec, { excludedSectionIds: ['X-B00'] })).toBeNull();
  });

  it('admits waitlisted and full sections only when full sections are included', () => {
    expect(reject(withStatus('waitlist'), { availabilityMode: 'include-full' })).toBeNull();
    expect(reject(withStatus('waitlist'), { availabilityMode: 'open-only' })).toBe('availability');
    expect(reject(withStatus('closed'), { availabilityMode: 'include-full' })).toBeNull();
    expect(reject(withStatus('closed'), { availabilityMode: 'open-only' })).toBe('availability');
  });

  it('always admits a section with unknown seats', () => {
    expect(reject(withStatus('unknown'), { availabilityMode: 'open-only' })).toBeNull();
  });

  it('ignores instructor, language and delivery: they are display only', () => {
    const other = section({ ...lec, language: 'fr', delivery: 'online', instructorIds: ['p2', 'p3'] });
    expect(reject(other, {})).toBeNull();
  });

  it('always admits sections whose time is not announced', () => {
    expect(reject(section({ ...lec, meetings: [{ type: 'tba' }] }), {})).toBeNull();
  });

  it('applies blocked times with half-open intervals', () => {
    expect(reject(lec, { blockedTimes: [{ day: 0, start: 11 * 60 + 20, end: 13 * 60 }] })).toBeNull();
    expect(reject(lec, { blockedTimes: [{ day: 0, start: 11 * 60, end: 13 * 60 }] })).toBe('blockedTime');
    expect(reject(lec, { blockedTimes: [{ day: 1, start: 10 * 60, end: 11 * 60 }] })).toBeNull();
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

  it('reports the first failing rule in the documented order', () => {
    const everything: Partial<HardConstraints> = {
      excludedSectionIds: ['X-A00'],
      availabilityMode: 'open-only',
      blockedTimes: [{ day: 0, start: 600, end: 660 }],
      requiredDaysOff: [0],
      earliestStart: 700,
      latestEnd: 650,
    };
    // H3, H4, H9, H5, H6, H7, H8: remove the earlier cause each time and the next one shows.
    expect(reject(withStatus('cancelled'), everything)).toBe('cancelled');
    expect(reject(withStatus('waitlist'), everything)).toBe('excluded');
    expect(reject(withStatus('waitlist'), { ...everything, excludedSectionIds: [] })).toBe('availability');
    expect(reject(lec, { ...everything, excludedSectionIds: [] })).toBe('blockedTime');
    expect(reject(lec, { ...everything, excludedSectionIds: [], blockedTimes: [] })).toBe('dayOff');
    expect(reject(lec, { earliestStart: 700, latestEnd: 650 })).toBe('tooEarly');
    expect(reject(lec, { latestEnd: 650 })).toBe('tooLate');
  });
});
