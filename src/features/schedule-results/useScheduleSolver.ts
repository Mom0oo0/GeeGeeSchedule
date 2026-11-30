import { useEffect, useMemo, useRef } from 'react';
import { useResultsStore } from '@/stores/resultsStore';
import { useLoadedTerm, useSelectedCourses } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { SolverCancelledError, SolverClient } from '@/workers/solverClient';
import { buildProblem, type BuiltProblem } from './buildProblem';

/** Wait for a pause in edits (typing, slider drags) before starting a search. */
const DEBOUNCE_MS = 200;
const LIMITS = { timeLimitMs: 6000 };

/**
 * Keeps solver results in sync with the workspace. Every input change cancels the in-flight search
 * and starts a new one after a short debounce. This effect is the boundary to an external system
 * (the worker), which is what effects are for.
 */
export function useScheduleSolver(): BuiltProblem | null {
  const term = useLoadedTerm();
  const selected = useSelectedCourses();
  const settings = useWorkspaceStore((s) => s.settings);
  const setSolver = useResultsStore((s) => s.setSolver);
  const clientRef = useRef<SolverClient | null>(null);

  const built = useMemo(
    () =>
      term
        ? buildProblem(
            term,
            selected.map((c) => c.code),
            settings,
          )
        : null,
    [term, selected, settings],
  );

  useEffect(() => {
    if (!built) return;
    if (built.problem.courses.length === 0) {
      setSolver({ status: 'idle' });
      return;
    }
    clientRef.current ??= new SolverClient();
    const client = clientRef.current;
    let cancelRun: (() => void) | null = null;

    const timer = setTimeout(() => {
      const current = useResultsStore.getState().solver;
      const previous =
        current.status === 'done' ? current.result : current.status === 'running' ? current.previous : null;
      setSolver({ status: 'running', progress: null, previous });
      const run = client.run(built.problem, LIMITS, (progress) => {
        setSolver({ status: 'running', progress, previous });
      });
      cancelRun = run.cancel;
      run.promise.then(
        (result) => setSolver({ status: 'done', result }),
        (error: unknown) => {
          if (error instanceof SolverCancelledError) return;
          setSolver({ status: 'error', message: error instanceof Error ? error.message : String(error) });
        },
      );
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      cancelRun?.();
    };
  }, [built, setSolver]);

  useEffect(() => () => clientRef.current?.dispose(), []);

  return built;
}
