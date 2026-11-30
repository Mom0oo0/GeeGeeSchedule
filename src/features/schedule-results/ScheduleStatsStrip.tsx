import type { ReactNode } from 'react';
import { useI18n } from '@/i18n';
import type { ScheduleStats } from './resolveSchedule';

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="truncate text-2xs text-ink-3">{label}</dt>
      <dd className="tabular truncate font-condensed text-md font-semibold text-ink">
        {value}
        {sub ? <span className="ml-1 font-sans text-xs font-normal text-ink-3">{sub}</span> : null}
      </dd>
    </div>
  );
}

export function ScheduleStatsStrip({ stats }: { stats: ScheduleStats }) {
  const { t, formatDuration, formatTime, formatNumber } = useI18n();
  const range =
    stats.earliestStart !== null && stats.latestEnd !== null
      ? `${formatTime(stats.earliestStart)} – ${formatTime(stats.latestEnd)}`
      : t('stats.none');
  return (
    <div>
      <h3 className="sr-only">{t('stats.heading')}</h3>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-4 2xl:grid-cols-8">
        <Stat
          label={t('stats.campusDays')}
          value={formatNumber(stats.campusDays, { maximumFractionDigits: 1 })}
        />
        <Stat label={t('stats.classTime')} value={formatDuration(stats.classMinutes)} />
        <Stat label={t('stats.gaps')} value={formatDuration(stats.gapMinutes)} />
        <Stat label={t('stats.longestGap')} value={formatDuration(stats.longestGapMinutes)} />
        <Stat label={`${t('stats.earliest')} – ${t('stats.latest')}`} value={range} />
        <Stat label={t('stats.credits')} value={stats.credits} />
        <Stat
          label={t('stats.rating')}
          value={
            stats.averageRating === null
              ? t('stats.none')
              : formatNumber(stats.averageRating, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
          }
          sub={t('stats.ratingCoverage', { rated: stats.ratedSections, total: stats.totalSections })}
        />
        <Stat
          label={t('stats.seats')}
          value={t('stats.seatsSummary', { open: stats.openSections, waitlist: stats.waitlistedSections })}
        />
      </dl>
      {stats.hasAlternatingWeeks ? (
        <p className="mt-1 text-2xs text-ink-3">{t('stats.alternatingNote')}</p>
      ) : null}
    </div>
  );
}
