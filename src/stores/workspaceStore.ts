import { create } from 'zustand';
import type { DayOfWeek, RankingGoals } from '@/engine';
import {
  DEFAULT_SETTINGS,
  type BlockedTime,
  type ScheduleSettings,
  type SectionChoice,
} from '@/lib/settings/settings';
import {
  COURSE_COLOR_COUNT,
  loadWorkspace,
  MAX_SELECTED_COURSES,
  PERSIST_VERSION,
  saveWorkspace,
  type SelectedCourse,
} from './persistence';

/** The student's intent: which term, which courses and sections, and every setting. Persisted locally. */
export interface WorkspaceState {
  readonly termId: string | null;
  readonly selections: Readonly<Record<string, readonly SelectedCourse[]>>;
  readonly settings: ScheduleSettings;
}

export interface WorkspaceActions {
  setTerm: (termId: string) => void;
  /** Returns false if the course is already selected or the limit is reached. */
  addCourse: (code: string) => boolean;
  removeCourse: (code: string) => void;
  replaceCourses: (codes: readonly string[]) => void;
  /** `null` puts the section back to plain "included". */
  setSectionChoice: (courseCode: string, sectionId: string, choice: SectionChoice | null) => void;
  patchSettings: (patch: Partial<ScheduleSettings>) => void;
  toggleGoal: (goal: keyof RankingGoals) => void;
  toggleDayOff: (day: DayOfWeek) => void;
  addBlockedTime: (block: Omit<BlockedTime, 'id'>) => void;
  removeBlockedTime: (id: string) => void;
  resetSettings: () => void;
}

export type WorkspaceStore = WorkspaceState & WorkspaceActions;

const INITIAL: WorkspaceState = { termId: null, selections: {}, settings: DEFAULT_SETTINGS };

function nextColor(courses: readonly SelectedCourse[]): number {
  const used = new Set(courses.map((c) => c.colorIndex));
  for (let i = 0; i < COURSE_COLOR_COUNT; i++) if (!used.has(i)) return i;
  return courses.length % COURSE_COLOR_COUNT;
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

const NO_COURSES: readonly SelectedCourse[] = [];

export function selectedCoursesOf(state: WorkspaceState): readonly SelectedCourse[] {
  return state.termId === null ? NO_COURSES : (state.selections[state.termId] ?? NO_COURSES);
}

let blockCounter = 0;
const newBlockId = () => `b${Date.now().toString(36)}${(blockCounter++).toString(36)}`;

export const useWorkspaceStore = create<WorkspaceStore>()((set, get) => {
  const updateSelection = (fn: (courses: readonly SelectedCourse[]) => readonly SelectedCourse[]) => {
    const { termId, selections } = get();
    if (termId === null) return;
    set({ selections: { ...selections, [termId]: fn(selections[termId] ?? []) } });
  };
  const patch = (p: Partial<ScheduleSettings>) => set({ settings: { ...get().settings, ...p } });

  return {
    ...INITIAL,
    ...loadWorkspace(),

    setTerm: (termId) => set({ termId }),

    addCourse: (code) => {
      const current = selectedCoursesOf(get());
      if (current.some((c) => c.code === code) || current.length >= MAX_SELECTED_COURSES) return false;
      updateSelection((courses) => [...courses, { code, colorIndex: nextColor(courses), sections: {} }]);
      return true;
    },

    removeCourse: (code) => updateSelection((courses) => courses.filter((c) => c.code !== code)),

    replaceCourses: (codes) =>
      updateSelection(() => {
        const unique = [...new Set(codes)].slice(0, MAX_SELECTED_COURSES);
        return unique.map((code, i) => ({ code, colorIndex: i % COURSE_COLOR_COUNT, sections: {} }));
      }),

    setSectionChoice: (courseCode, sectionId, choice) =>
      updateSelection((courses) =>
        courses.map((course) => {
          if (course.code !== courseCode) return course;
          const rest = Object.fromEntries(Object.entries(course.sections).filter(([id]) => id !== sectionId));
          return { ...course, sections: choice === null ? rest : { ...rest, [sectionId]: choice } };
        }),
      ),

    patchSettings: patch,

    toggleGoal: (goal) => {
      const { goals } = get().settings;
      patch({ goals: { ...goals, [goal]: !goals[goal] } });
    },

    toggleDayOff: (day) => {
      const { daysOff } = get().settings;
      patch({ daysOff: { ...daysOff, days: toggle(daysOff.days, day).sort() } });
    },

    addBlockedTime: (block) =>
      patch({ blockedTimes: [...get().settings.blockedTimes, { ...block, id: newBlockId() }] }),

    removeBlockedTime: (id) =>
      patch({ blockedTimes: get().settings.blockedTimes.filter((b) => b.id !== id) }),

    resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
  };
});

/** Persist on change, coalesced so a burst of edits is written once. */
const SAVE_DELAY_MS = 250;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function saveNow(): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const state = useWorkspaceStore.getState();
  saveWorkspace({
    version: PERSIST_VERSION,
    termId: state.termId,
    selections: state.selections,
    settings: state.settings,
  });
}

useWorkspaceStore.subscribe(() => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
});

/**
 * A change made just before the page is closed, reloaded or put in the background must not be lost
 * to the delay above, so a pending save is written at once. `pagehide` covers closing and reloading;
 * `visibilitychange` covers phones, where a backgrounded tab may be discarded without `pagehide`.
 */
function flushPendingSave(): void {
  if (saveTimer !== undefined) saveNow();
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingSave();
  });
}
