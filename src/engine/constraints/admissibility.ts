import { intervalsOverlap } from '../time';
import type {
  AvailabilityMode,
  AvailabilityStatus,
  HardConstraints,
  Section,
  SectionRejectionReason,
} from '../types';

/** docs/scheduling-semantics.md §5.1. Cancelled sections are never admissible (H3). */
export function isStatusAdmissible(status: AvailabilityStatus, mode: AvailabilityMode): boolean {
  switch (status) {
    case 'cancelled':
    case 'closed':
      return false;
    case 'open':
    case 'unknown':
      return true;
    case 'waitlist':
      return mode === 'allow-waitlist';
  }
}

/**
 * Tests every hard constraint that depends on a single section (H3–H9).
 * Returns the first failing reason in the documented order (H3, H4, H9, H5, H6, H7, H8) so
 * diagnostics are deterministic, or null when the section is admissible.
 */
export function sectionRejectionReason(
  section: Section,
  constraints: HardConstraints,
  excludedSections: ReadonlySet<string>,
): SectionRejectionReason | null {
  const { status } = section.availability;
  if (status === 'cancelled') return 'cancelled';
  if (excludedSections.has(section.id)) return 'excluded';
  if (!isStatusAdmissible(status, constraints.availabilityMode)) return 'availability';

  const { blockedTimes, requiredDaysOff, earliestStart, latestEnd } = constraints;
  for (const meeting of section.meetings) {
    if (meeting.type !== 'timed') continue;
    if (
      blockedTimes.some(
        (b) => b.day === meeting.day && intervalsOverlap(meeting.start, meeting.end, b.start, b.end),
      )
    ) {
      return 'blockedTime';
    }
  }
  for (const meeting of section.meetings) {
    if (meeting.type === 'timed' && requiredDaysOff.includes(meeting.day)) return 'dayOff';
  }
  for (const meeting of section.meetings) {
    if (meeting.type === 'timed' && earliestStart !== null && meeting.start < earliestStart) {
      return 'tooEarly';
    }
  }
  for (const meeting of section.meetings) {
    if (meeting.type === 'timed' && latestEnd !== null && meeting.end > latestEnd) return 'tooLate';
  }
  return null;
}
