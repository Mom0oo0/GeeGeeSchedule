import { intervalsOverlap } from '../time';
import type {
  AvailabilityMode,
  AvailabilityStatus,
  HardConstraints,
  Section,
  SectionRejectionReason,
} from '../types';

/** docs/scheduling-semantics.md §5.1. Cancelled sections are never admissible (H3). */
export function isStatusAdmissible(
  status: AvailabilityStatus,
  mode: AvailabilityMode,
  allowUnknown: boolean,
): boolean {
  switch (status) {
    case 'cancelled':
      return false;
    case 'open':
      return true;
    case 'waitlist':
      return mode !== 'open-only';
    case 'closed':
      return mode === 'planning';
    case 'unknown':
      return mode === 'planning' || allowUnknown;
  }
}

/**
 * Tests every hard constraint that depends on a single section (H3, H5–H14 minus H4/H15, H16).
 * Returns the first failing reason in a fixed order so diagnostics are deterministic, or null.
 * Locks (H4) and the waitlisted-course count (H15) involve more than one section and are handled
 * during option enumeration and search.
 */
export function sectionRejectionReason(
  section: Section,
  constraints: HardConstraints,
  excludedSections: ReadonlySet<string>,
  excludedInstructors: ReadonlySet<string>,
): SectionRejectionReason | null {
  const { availability } = section;
  if (availability.status === 'cancelled') return 'cancelled';
  if (excludedSections.has(section.id)) return 'excluded';
  if (section.instructorIds.some((id) => excludedInstructors.has(id))) return 'excludedInstructor';
  if (
    !isStatusAdmissible(
      availability.status,
      constraints.availabilityMode,
      constraints.allowUnknownAvailability,
    )
  ) {
    return 'availability';
  }
  if (availability.status === 'waitlist' && constraints.maxWaitlistSize !== null) {
    if (availability.waitlistSize === null || availability.waitlistSize > constraints.maxWaitlistSize) {
      return 'waitlistTooLong';
    }
  }
  if (constraints.languages !== null && section.language !== 'bilingual') {
    if (!constraints.languages.includes(section.language)) return 'language';
  }
  if (constraints.deliveryModes !== null && !constraints.deliveryModes.includes(section.delivery)) {
    return 'delivery';
  }
  if (!constraints.allowTba && section.meetings.some((m) => m.type === 'tba')) return 'tba';

  for (const meeting of section.meetings) {
    if (meeting.type !== 'timed') continue;
    if (
      constraints.blockedTimes.some(
        (b) => b.day === meeting.day && intervalsOverlap(meeting.start, meeting.end, b.start, b.end),
      )
    ) {
      return 'blockedTime';
    }
  }
  for (const meeting of section.meetings) {
    if (meeting.type === 'timed' && constraints.requiredDaysOff.includes(meeting.day)) return 'dayOff';
  }
  const { earliestStart, latestEnd } = constraints;
  for (const meeting of section.meetings) {
    if (meeting.type !== 'timed') continue;
    if (earliestStart !== null && meeting.start < earliestStart) return 'tooEarly';
  }
  for (const meeting of section.meetings) {
    if (meeting.type !== 'timed') continue;
    if (latestEnd !== null && meeting.end > latestEnd) return 'tooLate';
  }
  return null;
}
