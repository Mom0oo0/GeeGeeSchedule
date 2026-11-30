import { CircleCheck, Info, LoaderCircle } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { useI18n } from '@/i18n';
import { useResultsStore } from '@/stores/resultsStore';

/**
 * Search state in words: running, complete (every schedule found), or stopped early. A search that
 * stopped early is never presented as complete.
 */
export function SolverStatus() {
  const { t, formatNumber } = useI18n();
  const solver = useResultsStore((s) => s.solver);

  if (solver.status === 'running') {
    return (
      <p role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs text-ink-3">
        <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
        {solver.progress
          ? t('results.searchingProgress', { count: formatNumber(solver.progress.schedulesFound) })
          : t('results.searching')}
      </p>
    );
  }
  if (solver.status !== 'done') return null;
  const { result } = solver;
  if (result.totalSchedules === 0) return null;
  const complete = result.status === 'complete';

  return (
    <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs text-ink-3">
      {complete ? (
        <CircleCheck aria-hidden className="size-3.5 text-ok" />
      ) : (
        <Info aria-hidden className="size-3.5 text-warn" />
      )}
      <Tooltip content={complete ? t('results.statusCompleteTitle') : t('results.statusPartialTitle')}>
        <button
          type="button"
          className="cursor-help rounded-sm underline decoration-dotted underline-offset-2"
        >
          {complete ? t('results.statusComplete') : t('results.statusPartial')}
        </button>
      </Tooltip>
    </div>
  );
}
