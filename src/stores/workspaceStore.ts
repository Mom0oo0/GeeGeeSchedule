import { create } from 'zustand';
import type { DayOfWeek, MetricWeights } from '@/engine';
import { matchingPreset, PRESET_WEIGHTS, type PresetId } from '@/lib/settings/presets';
import {
  DEFAULT_SETTINGS,
  type BlockedTime,
  type InstructorStance,
  type ScheduleSettings,
} from '@/lib/settings/settings';
import {
  COURSE_COLOR_COUNT,
  loadWorkspace,
  MAX_SELECTED_COURSES,
  PERSIST_VERSION,
  saveWorkspace,
  type SelectedCourse,
} from './persistence';

/** The student's intent: which term, which courses, and every setting. Persisted locally. */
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
  patchSettings: (patch: Partial<ScheduleSettings>) => void;
  setWeight: (metric: keyof MetricWeights, weight: number) => void;
  applyPreset: (preset: PresetId) => void;
  toggleDayOff: (day: DayOfWeek) => void;
  /** Locks a section and unlocks its alternatives in the same component (they cannot coexist). */
  toggleLock: (sectionId: string, alternativeIds: readonly string[]) => void;
  toggleExclude: (sectionId: string) => void;
  setInstructorStance: (instructorId: string, stance: InstructorStance | null) => void;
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

export function activePreset(state: WorkspaceState): PresetId | null {
  return matchingPreset(state.settings.weights);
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
      updateSelection((courses) => [...courses, { code, colorIndex: nextColor(courses) }]);
      return true;
    },

    removeCourse: (code) => updateSelection((courses) => courses.filter((c) => c.code !== code)),

    replaceCourses: (codes) =>
      updateSelection(() => {
        const unique = [...new Set(codes)].slice(0, MAX_SELECTED_COURSES);
        return unique.map((code, i) => ({ code, colorIndex: i % COURSE_COLOR_COUNT }));
      }),

    patchSettings: patch,

    setWeight: (metric, weight) => patch({ weights: { ...get().settings.weights, [metric]: weight } }),

    applyPreset: (preset) => patch({ weights: PRESET_WEIGHTS[preset] }),

    toggleDayOff: (day) => {
      const { daysOff } = get().settings;
      patch({ daysOff: { ...daysOff, days: toggle(daysOff.days, day).sort() } });
    },

    toggleLock: (sectionId, alternativeIds) => {
      const { lockedSectionIds, excludedSectionIds } = get().settings;
      const isLocked = lockedSectionIds.includes(sectionId);
      patch({
        lockedSectionIds: isLocked
          ? lockedSectionIds.filter((id) => id !== sectionId)
          : [...lockedSectionIds.filter((id) => !alternativeIds.includes(id)), sectionId],
        excludedSectionIds: excludedSectionIds.filter((id) => id !== sectionId),
      });
    },

    toggleExclude: (sectionId) => {
      const { lockedSectionIds, excludedSectionIds } = get().settings;
      patch({
        excludedSectionIds: toggle(excludedSectionIds, sectionId),
        lockedSectionIds: lockedSectionIds.filter((id) => id !== sectionId),
      });
    },

    setInstructorStance: (instructorId, stance) => {
      const rest = Object.fromEntries(
        Object.entries(get().settings.instructors).filter(([id]) => id !== instructorId),
      );
      patch({ instructors: stance === null ? rest : { ...rest, [instructorId]: stance } });
    },

    addBlockedTime: (block) =>
      patch({ blockedTimes: [...get().settings.blockedTimes, { ...block, id: newBlockId() }] }),

    removeBlockedTime: (id) =>
      patch({ blockedTimes: get().settings.blockedTimes.filter((b) => b.id !== id) }),

    resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
  };
});

/** Persist on change, coalesced so dragging a slider doesn't write on every frame. */
const SAVE_DELAY_MS = 250;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
useWorkspaceStore.subscribe((state) => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveWorkspace({
      version: PERSIST_VERSION,
      termId: state.termId,
      selections: state.selections,
      settings: state.settings,
    });
  }, SAVE_DELAY_MS);
});
