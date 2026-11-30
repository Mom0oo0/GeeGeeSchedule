import type { Course, Instructor, Schedule, Section } from '@/engine';
import { sectionRating } from '@/engine';
import type { SelectedCourse } from '@/stores/persistence';

export interface ResolvedCourse {
  readonly course: Course;
  readonly colorIndex: number;
  readonly groupId: string;
  readonly sections: readonly Section[];
}

/** A schedule joined with the course data needed to display it. */
export interface ResolvedSchedule {
  readonly schedule: Schedule;
  readonly courses: readonly ResolvedCourse[];
}

export function sectionsById(courses: readonly Course[]): Map<string, Section> {
  const map = new Map<string, Section>();
  for (const course of courses)
    for (const group of course.sectionGroups)
      for (const component of group.components) for (const s of component.sections) map.set(s.id, s);
  return map;
}

export function resolveSchedule(
  schedule: Schedule,
  coursesByCode: ReadonlyMap<string, Course>,
  selected: readonly SelectedCourse[],
): ResolvedSchedule {
  const colors = new Map(selected.map((s) => [s.code, s.colorIndex]));
  const courses: ResolvedCourse[] = [];
  for (const choice of schedule.choices) {
    const course = coursesByCode.get(choice.courseCode);
    if (!course) continue;
    const byId = sectionsById([course]);
    courses.push({
      course,
      colorIndex: colors.get(course.code) ?? 0,
      groupId: choice.groupId,
      sections: choice.sectionIds.map((id) => byId.get(id)).filter((s): s is Section => s !== undefined),
    });
  }
  return { schedule, courses };
}

export interface ScheduleStats {
  readonly campusDays: number;
  readonly classMinutes: number;
  readonly campusMinutes: number;
  readonly gapMinutes: number;
  readonly longestGapMinutes: number;
  readonly earliestStart: number | null;
  readonly latestEnd: number | null;
  /** Weekdays (Mon–Fri) with no timed meeting in either week. */
  readonly weekdaysOff: number;
  readonly credits: number;
  readonly averageRating: number | null;
  readonly ratedSections: number;
  readonly totalSections: number;
  readonly openSections: number;
  readonly waitlistedSections: number;
  readonly otherStatusSections: number;
  readonly hasAlternatingWeeks: boolean;
}

/**
 * Display statistics. Gap and campus figures come from the engine's raw metrics (so they match the
 * score exactly); the rest are simple aggregates. Class minutes are averaged over odd and even weeks
 * like the engine's metrics.
 */
export function scheduleStats(
  resolved: ResolvedSchedule,
  instructors: Readonly<Record<string, Instructor>>,
): ScheduleStats {
  const { metrics } = resolved.schedule.score;
  const sections = resolved.courses.flatMap((c) => c.sections);
  let classMinutes = 0;
  let earliest: number | null = null;
  let latest: number | null = null;
  let alternating = false;
  const busyDays = new Set<number>();

  for (const section of sections) {
    for (const m of section.meetings) {
      if (m.type !== 'timed') continue;
      const weight = m.weekPattern === 'every' ? 1 : 0.5;
      if (m.weekPattern !== 'every') alternating = true;
      classMinutes += (m.end - m.start) * weight;
      earliest = earliest === null ? m.start : Math.min(earliest, m.start);
      latest = latest === null ? m.end : Math.max(latest, m.end);
      busyDays.add(m.day);
    }
  }

  let ratingSum = 0;
  let rated = 0;
  for (const section of sections) {
    const r = sectionRating(section, instructors);
    if (r.rated) {
      ratingSum += r.rating;
      rated++;
    }
  }

  const status = (s: Section) => s.availability.status;
  return {
    campusDays: metrics.campusDays.raw,
    classMinutes,
    campusMinutes: metrics.campusTime.raw,
    gapMinutes: metrics.gaps.raw,
    longestGapMinutes: metrics.maxGap.raw,
    earliestStart: earliest,
    latestEnd: latest,
    weekdaysOff: [0, 1, 2, 3, 4].filter((d) => !busyDays.has(d)).length,
    credits: resolved.courses.reduce((sum, c) => sum + c.course.credits, 0),
    averageRating: rated > 0 ? ratingSum / rated : null,
    ratedSections: rated,
    totalSections: sections.length,
    openSections: sections.filter((s) => status(s) === 'open').length,
    waitlistedSections: sections.filter((s) => status(s) === 'waitlist').length,
    otherStatusSections: sections.filter((s) => status(s) !== 'open' && status(s) !== 'waitlist').length,
    hasAlternatingWeeks: alternating,
  };
}
