/**
 * Per-section and per-course metrics that are additive over a schedule (docs/scoring-model.md §4.1–§4.3).
 */
import type { DeliveryMode, Instructor, Section } from '../types';
import {
  AVAILABILITY_COST,
  DELIVERY_PARTIAL_MISMATCH,
  RATING_MAX,
  RATING_MIN,
  RATING_PRIOR_MEAN,
  RATING_PRIOR_STRENGTH,
} from './constants';

/** Bayesian shrinkage toward the prior: (C·m + n·r) / (C + n). */
export function adjustedRating(overall: number, reviewCount: number): number {
  return (
    (RATING_PRIOR_STRENGTH * RATING_PRIOR_MEAN + reviewCount * overall) /
    (RATING_PRIOR_STRENGTH + reviewCount)
  );
}

export function instructorAdjustedRating(instructor: Instructor | undefined): number | null {
  if (!instructor?.rating) return null;
  return adjustedRating(instructor.rating.overall, instructor.rating.reviewCount);
}

/** Mean adjusted rating of a section's rated instructors; the neutral prior when none are rated. */
export function sectionRating(
  section: Section,
  instructors: Readonly<Record<string, Instructor>>,
): { rating: number; rated: boolean } {
  let sum = 0;
  let count = 0;
  for (const id of section.instructorIds) {
    const r = instructorAdjustedRating(instructors[id]);
    if (r !== null) {
      sum += r;
      count++;
    }
  }
  return count === 0 ? { rating: RATING_PRIOR_MEAN, rated: false } : { rating: sum / count, rated: true };
}

/** Mean over the option's sections of (5 − rating) / 4, on [0, 1]. */
export function courseRatingPenalty(
  sections: readonly Section[],
  instructors: Readonly<Record<string, Instructor>>,
): number {
  if (sections.length === 0) return 0;
  let sum = 0;
  for (const s of sections) {
    sum += (RATING_MAX - sectionRating(s, instructors).rating) / (RATING_MAX - RATING_MIN);
  }
  return sum / sections.length;
}

export function availabilityCost(section: Section): number {
  const a = section.availability;
  switch (a.status) {
    case 'open':
      return AVAILABILITY_COST.open;
    case 'unknown':
      return AVAILABILITY_COST.unknown;
    // Cancelled sections are never admissible; they are costed like closed for completeness.
    case 'closed':
    case 'cancelled':
      return AVAILABILITY_COST.closed;
    case 'waitlist':
      if (a.waitlistSize !== null && a.waitlistCapacity !== null && a.waitlistCapacity > 0) {
        return (
          AVAILABILITY_COST.waitlistBase +
          AVAILABILITY_COST.waitlistSpan * Math.min(1, a.waitlistSize / a.waitlistCapacity)
        );
      }
      return AVAILABILITY_COST.waitlistUnknownSize;
  }
}

export function deliveryMismatch(actual: DeliveryMode, preferred: DeliveryMode): number {
  if (actual === preferred) return 0;
  if (actual === 'hybrid' || preferred === 'hybrid') return DELIVERY_PARTIAL_MISMATCH;
  return 1;
}

export function sectionHasInstructorIn(section: Section, ids: ReadonlySet<string>): boolean {
  return section.instructorIds.some((id) => ids.has(id));
}
