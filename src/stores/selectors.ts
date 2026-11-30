import { useShallow } from 'zustand/react/shallow';
import type { RankedSchedule, Schedule, SolveResult } from '@/engine';
import { useCatalogStore, type LoadedTerm, type LoadState } from './catalogStore';
import type { SelectedCourse } from './persistence';
import { latestResult, useResultsStore, type ScheduleList, type ScheduleSelection } from './resultsStore';
import { selectedCoursesOf, useWorkspaceStore } from './workspaceStore';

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

export interface CurrentSchedule {
  readonly schedule: Schedule | null;
  /** The list being browsed and the schedule's position in it. */
  readonly list: ScheduleList;
  readonly index: number;
  readonly listLength: number;
  /** Set when the schedule is one of the ranked top picks, whichever list it was opened from. */
  readonly ranked: { readonly rank: number; readonly entry: RankedSchedule } | null;
}

/**
 * Resolves the viewed schedule against a result. Falls back to the other list if the schedule left
 * the one it was opened from, and to the first top pick (or schedule 1) if it is gone entirely.
 */
export function currentScheduleOf(
  result: SolveResult | null,
  selected: ScheduleSelection | null,
): CurrentSchedule {
  const lists: Record<ScheduleList, readonly Schedule[]> = {
    ranked: result?.ranked ?? [],
    all: result?.schedules ?? [],
  };
  const fallback: ScheduleList = lists.ranked.length > 0 ? 'ranked' : 'all';
  let list = fallback;
  let index = 0;
  if (selected) {
    const order: ScheduleList[] = selected.list === 'ranked' ? ['ranked', 'all'] : ['all', 'ranked'];
    for (const candidate of order) {
      const found = lists[candidate].findIndex((s) => s.key === selected.key);
      if (found !== -1) {
        list = candidate;
        index = found;
        break;
      }
    }
  }
  const schedule = lists[list][index] ?? null;
  const rank = schedule ? (result?.ranked.findIndex((s) => s.key === schedule.key) ?? -1) : -1;
  const entry = rank === -1 ? undefined : result?.ranked[rank];
  return {
    schedule,
    list,
    index,
    listLength: lists[list].length,
    ranked: entry ? { rank: rank + 1, entry } : null,
  };
}

export function useCurrentSchedule(): CurrentSchedule {
  const result = useLatestResult();
  const selected = useResultsStore((s) => s.selected);
  return currentScheduleOf(result, selected);
}
