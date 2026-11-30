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
      section.meetings.forEach((meeting, mi) => {
        if (meeting.type !== 'timed') return;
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
