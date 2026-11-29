import type { Course, Section, Term, TimedMeeting } from '@/engine/types';

/**
 * A deliberately tiny, independent feasibility check for asserting facts about the demo data
 * (e.g. "BIO1130 has no valid option", "each sample plan has a schedule"). It follows
 * docs/scheduling-semantics.md §2.1 and §3 and ignores availability other than cancellations.
 * It does not import the engine so it cannot inherit an engine bug.
 */

function conflict(a: TimedMeeting, b: TimedMeeting, term: Term): boolean {
  const weeks = a.weekPattern === 'every' || b.weekPattern === 'every' || a.weekPattern === b.weekPattern;
  const s1 = a.startDate ?? term.startDate;
  const e1 = a.endDate ?? term.endDate;
  const s2 = b.startDate ?? term.startDate;
  const e2 = b.endDate ?? term.endDate;
  return a.day === b.day && a.start < b.end && b.start < a.end && weeks && s1 <= e2 && s2 <= e1;
}

function timedMeetings(sections: readonly Section[]): TimedMeeting[] {
  return sections.flatMap((s) => s.meetings.filter((m): m is TimedMeeting => m.type === 'timed'));
}

function internallyConsistent(sections: readonly Section[], term: Term): boolean {
  const meetings = timedMeetings(sections);
  return meetings.every((m, i) => meetings.slice(i + 1).every((n) => !conflict(m, n, term)));
}

/** All conflict-free options of one course (one group, one section per component). */
export function courseOptions(course: Course, term: Term): Section[][] {
  const options: Section[][] = [];
  for (const group of course.sectionGroups) {
    let partial: Section[][] = [[]];
    for (const component of group.components) {
      const live = component.sections.filter((s) => s.availability.status !== 'cancelled');
      partial = partial.flatMap((p) => live.map((s) => [...p, s]));
    }
    options.push(...partial.filter((o) => internallyConsistent(o, term)));
  }
  return options;
}

/** Backtracking search for one conflict-free schedule containing every course, or null. */
export function findSchedule(courses: readonly Course[], term: Term): Section[][] | null {
  const optionLists = courses.map((c) => courseOptions(c, term));
  const chosen: Section[][] = [];
  const search = (i: number): boolean => {
    if (i === optionLists.length) return true;
    for (const option of optionLists[i] ?? []) {
      if (internallyConsistent([...chosen.flat(), ...option], term)) {
        chosen.push(option);
        if (search(i + 1)) return true;
        chosen.pop();
      }
    }
    return false;
  };
  return search(0) ? chosen : null;
}
