import type { Course, Schedule, Section } from '@/engine';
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

export interface FullSection {
  readonly course: Course;
  readonly section: Section;
}

/**
 * Sections of a schedule with no open seat right now (full, or waitlist only). They are marked for
 * the student and never ranked lower.
 */
export function fullSections(resolved: ResolvedSchedule): FullSection[] {
  return resolved.courses.flatMap((c) =>
    c.sections
      .filter(({ availability }) => availability.status === 'closed' || availability.status === 'waitlist')
      .map((section) => ({ course: c.course, section })),
  );
}
