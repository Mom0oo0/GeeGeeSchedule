/**
 * The ranking measures of docs/ranking-model.md §3. Every value is a whole number taken over the
 * two-week cycle: week A and week B are measured separately and added.
 */
import type { Course, RankMeasures, RankingPreferences, Section } from '../types';
import { expandWeeks, type SlotMeeting } from './week';

function dayMask(days: readonly number[]): number {
  let mask = 0;
  for (const day of days) mask |= 1 << day;
  return mask;
}

/** Measures of a complete schedule. `sectionMisses` comes from the chosen options (see below). */
export function measureSchedule(
  slots: readonly SlotMeeting[],
  prefs: RankingPreferences,
  sectionMisses: number,
): RankMeasures {
  const { preferredStart, preferredEnd } = prefs;
  const offMask = dayMask(prefs.preferredDaysOff);
  let days = 0;
  let gapMinutes = 0;
  let earlyStartDays = 0;
  let lateEndDays = 0;
  let daysOffBroken = 0;

  for (const week of expandWeeks(slots)) {
    for (let d = 0; d < week.length; d++) {
      const day = week[d]!;
      const first = day[0];
      if (!first) continue;
      days++;
      // prevEnd is a running maximum, so nested or overlapping meetings never create a gap.
      let prevEnd = first.end;
      for (let i = 1; i < day.length; i++) {
        const m = day[i]!;
        if (m.start > prevEnd) gapMinutes += m.start - prevEnd;
        if (m.end > prevEnd) prevEnd = m.end;
      }
      if (preferredStart !== null && first.start < preferredStart) earlyStartDays++;
      if (preferredEnd !== null && prevEnd > preferredEnd) lateEndDays++;
      if ((offMask & (1 << d)) !== 0) daysOffBroken++;
    }
  }

  return {
    days,
    gapMinutes,
    missed: earlyStartDays + lateEndDays + daysOffBroken + 2 * sectionMisses,
    earlyStartDays,
    lateEndDays,
    daysOffBroken,
    sectionMisses,
  };
}

/**
 * Component kinds of a course for which the student preferred at least one section, judged on the
 * full course data (docs/ranking-model.md §3.2).
 */
export function preferredKinds(course: Course, preferred: ReadonlySet<string>): ReadonlySet<string> {
  const kinds = new Set<string>();
  if (preferred.size === 0) return kinds;
  for (const group of course.sectionGroups) {
    for (const component of group.components) {
      if (component.sections.some((s) => preferred.has(s.id))) kinds.add(component.kind);
    }
  }
  return kinds;
}

/** How many preferred kinds an option fails to satisfy. */
export function optionSectionMisses(
  sections: readonly Section[],
  kinds: ReadonlySet<string>,
  preferred: ReadonlySet<string>,
): number {
  if (kinds.size === 0) return 0;
  const satisfied = new Set<string>();
  for (const s of sections) if (preferred.has(s.id) && kinds.has(s.kind)) satisfied.add(s.kind);
  return kinds.size - satisfied.size;
}
