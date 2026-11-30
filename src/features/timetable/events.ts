import type { TimedMeeting } from '@/engine';
import type { ResolvedCourse } from '@/features/schedule-results/resolveSchedule';
import type { EventDetailsData } from './EventDetails';

export interface TimetableEvent extends EventDetailsData {
  readonly id: string;
  readonly meeting: TimedMeeting;
}

export function eventsOf(courses: readonly ResolvedCourse[]): TimetableEvent[] {
  const events: TimetableEvent[] = [];
  for (const rc of courses) {
    rc.sections.forEach((section) => {
      // A section can list the same weekly slot once per date range; the grid shows it once.
      const shown = new Set<string>();
      section.meetings.forEach((meeting, mi) => {
        if (meeting.type !== 'timed') return;
        const slot = `${meeting.day}|${meeting.start}|${meeting.end}|${meeting.weekPattern}`;
        if (shown.has(slot)) return;
        shown.add(slot);
        events.push({
          id: `${section.id}#${mi}`,
          course: rc.course,
          section,
          colorIndex: rc.colorIndex,
          meeting,
        });
      });
    });
  }
  return events;
}
