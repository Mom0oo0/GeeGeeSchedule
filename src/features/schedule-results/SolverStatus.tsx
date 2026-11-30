import { CircleCheck, Info, LoaderCircle } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { useI18n } from '@/i18n';
import { useResultsStore } from '@/stores/resultsStore';

/** Search state in words: running, exact (proven), or best found within the time limit. */
export function SolverStatus() {
  const { t, formatNumber } = useI18n();
  const solver = useResultsStore((s) => s.solver);

  if (solver.status === 'running') {
    return (
      <p role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs text-ink-3">
        <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
        {solver.progress
          ? t('results.searchingProgress', { nodes: formatNumber(solver.progress.nodesExplored) })
          : t('results.searching')}
      </p>
    );
  }
  if (solver.status !== 'done') return null;
  const { result } = solver;
  if (result.status !== 'optimal' && result.status !== 'best-found') return null;
  const optimal = result.status === 'optimal';
  const ms = result.stats.elapsedMs;
  const elapsed =
    ms < 1000
      ? t('units.milliseconds', { ms: Math.max(1, Math.round(ms)) })
      : t('units.seconds', { s: formatNumber(ms / 1000, { maximumFractionDigits: 1 }) });

  return (
    <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs text-ink-3">
      {optimal ? (
        <CircleCheck aria-hidden className="size-3.5 text-ok" />
      ) : (
        <Info aria-hidden className="size-3.5 text-warn" />
      )}
      <Tooltip content={optimal ? t('results.statusOptimalTitle') : t('results.statusBestFoundTitle')}>
        <button
          type="button"
          className="cursor-help rounded-sm underline decoration-dotted underline-offset-2"
        >
          {optimal
            ? t('results.statusOptimal', { count: result.schedules.length })
            : t('results.statusBestFound')}
        </button>
      </Tooltip>
      <span className="tabular">
        {t('results.stats', {
          evaluated: formatNumber(result.stats.completeSchedulesEvaluated),
          time: elapsed,
        })}
      </span>
    </div>
  );
}
