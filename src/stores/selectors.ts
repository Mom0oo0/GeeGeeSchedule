import { useShallow } from 'zustand/react/shallow';
import { useCatalogStore, type LoadedTerm, type LoadState } from './catalogStore';
import { latestResult, useResultsStore } from './resultsStore';
import { selectedCoursesOf, useWorkspaceStore } from './workspaceStore';
import type { SelectedCourse } from './persistence';
import type { Schedule, SolveResult } from '@/engine';

/** Shared so selectors return a stable reference (a fresh object would re-render forever). */
const IDLE: LoadState<LoadedTerm> = { status: 'idle' };

export function useTermState(): LoadState<LoadedTerm> {
  const termId = useWorkspaceStore((s) => s.termId);
  return useCatalogStore((s) => (termId ? (s.terms[termId] ?? IDLE) : IDLE));
}

export function useLoadedTerm(): LoadedTerm | null {
  const state = useTermState();
  return state.status === 'ready' ? state.data : null;
}

export function useSelectedCourses(): readonly SelectedCourse[] {
  return useWorkspaceStore(useShallow(selectedCoursesOf));
}

export function useLatestResult(): SolveResult | null {
  return useResultsStore((s) => latestResult(s.solver));
}

/** The schedule being viewed: the selected key if still ranked, otherwise the best one. */
export function useCurrentSchedule(): { schedule: Schedule | null; index: number; total: number } {
  const result = useLatestResult();
  const selectedKey = useResultsStore((s) => s.selectedKey);
  const schedules = result?.schedules ?? [];
  const found = schedules.findIndex((s) => s.key === selectedKey);
  const index = found === -1 ? 0 : found;
  return { schedule: schedules[index] ?? null, index, total: schedules.length };
}
