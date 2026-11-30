import { METRIC_IDS, type ScoreBreakdown as Breakdown } from '@/engine';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useI18n } from '@/i18n';

/**
 * The score with its derivation one click away: each active factor's weight and how well it is met
 * (1 − penalty), so the number is never an unexplained percentage.
 */
export function ScoreBadge({ score }: { score: Breakdown }) {
  const { t, formatNumber } = useI18n();
  const value = Math.round(score.score);
  const active = METRIC_IDS.filter((id) => score.metrics[id].active).sort(
    (a, b) => score.metrics[b].weight - score.metrics[a].weight,
  );
  return (
    <Popover>
      <PopoverTrigger
        className="tabular inline-flex h-7 items-center gap-1.5 rounded-md bg-accent-soft px-2 text-sm font-medium text-accent-text hover:brightness-95"
        aria-label={`${t('results.score', { score: value })}. ${t('results.scoreTitle')}`}
      >
        {t('results.score', { score: value })}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <h3 className="text-sm font-semibold text-ink">{t('results.scoreTitle')}</h3>
        <p className="mt-1 text-xs text-ink-2">{t('results.scoreExplain')}</p>
        <table className="mt-3 w-full text-xs">
          <thead>
            <tr className="text-left text-ink-3">
              <th className="pb-1 font-medium">{t('results.factor')}</th>
              <th className="pb-1 text-right font-medium">{t('results.penaltyShare')}</th>
            </tr>
          </thead>
          <tbody>
            {active.map((id) => {
              const m = score.metrics[id];
              const met = Math.round((1 - m.penalty) * 100);
              return (
                <tr key={id} className="border-t border-line">
                  <td className="py-1 pr-2 text-ink-2">
                    {t(`preferences.weights.${id}`)}
                    <span className="tabular ml-1 text-ink-3">×{m.weight}</span>
                  </td>
                  <td className="py-1">
                    <div className="flex items-center justify-end gap-2">
                      <span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-3">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${met}%` }} />
                      </span>
                      <span className="tabular w-8 text-right text-ink">{formatNumber(met)}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </PopoverContent>
    </Popover>
  );
}
