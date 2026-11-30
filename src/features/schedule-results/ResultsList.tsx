import { useMemo } from 'react';
import type { Course, Schedule } from '@/engine';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import type { SelectedCourse } from '@/stores/persistence';
import { useResultsStore } from '@/stores/resultsStore';
import { resolveSchedule } from './resolveSchedule';
import { ScheduleFingerprint } from './ScheduleFingerprint';

function ResultItem({
  schedule,
  rank,
  selected,
  coursesByCode,
  selectedCourses,
  orientation,
  onSelect,
}: {
  schedule: Schedule;
  rank: number;
  selected: boolean;
  coursesByCode: ReadonlyMap<string, Course>;
  selectedCourses: readonly SelectedCourse[];
  orientation: 'vertical' | 'horizontal';
  onSelect?: (key: string) => void;
}) {
  const { t, formatDuration, formatNumber } = useI18n();
  const select = useResultsStore((s) => s.selectSchedule);
  const resolved = useMemo(
    () => resolveSchedule(schedule, coursesByCode, selectedCourses),
    [schedule, coursesByCode, selectedCourses],
  );
  const m = schedule.score.metrics;
  return (
    <li className={orientation === 'horizontal' ? 'shrink-0' : undefined}>
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => {
          select(schedule.key);
          onSelect?.(schedule.key);
        }}
        className={cn(
          'relative flex w-full items-center gap-3 rounded-md border px-2.5 py-2 text-left transition-colors',
          selected ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2',
          orientation === 'horizontal' && 'w-auto pr-3',
        )}
      >
        <span
          className={cn(
            'tabular w-5 text-right text-xs',
            selected ? 'font-semibold text-accent-text' : 'text-ink-3',
          )}
        >
          {rank}
        </span>
        <ScheduleFingerprint courses={resolved.courses} />
        <span className="flex min-w-0 flex-col">
          <span className="tabular text-sm font-medium text-ink">
            {t('results.score', { score: Math.round(schedule.score.score) })}
          </span>
          <span className="tabular truncate text-xs text-ink-3">
            {formatNumber(m.campusDays.raw, { maximumFractionDigits: 1 })}{' '}
            {t('stats.campusDays').toLowerCase()}
          </span>
          <span className="tabular truncate text-xs text-ink-3">
            {formatDuration(m.gaps.raw)} {t('stats.gaps').toLowerCase()}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Ranked schedules. Ranks are a true sequence (best first), so numbering them is meaningful. */
export function ResultsList({
  schedules,
  selectedKey,
  coursesByCode,
  selectedCourses,
  orientation = 'vertical',
  onSelect,
}: {
  schedules: readonly Schedule[];
  selectedKey: string | null;
  coursesByCode: ReadonlyMap<string, Course>;
  selectedCourses: readonly SelectedCourse[];
  orientation?: 'vertical' | 'horizontal';
  /** Called after a schedule is chosen, e.g. to switch to the timetable on phones. */
  onSelect?: (key: string) => void;
}) {
  const { t } = useI18n();
  const current =
    selectedKey && schedules.some((s) => s.key === selectedKey) ? selectedKey : schedules[0]?.key;
  return (
    <ol
      aria-label={t('results.selectedLabel')}
      className={cn(
        orientation === 'vertical'
          ? 'flex flex-col gap-0.5'
          : 'flex scrollbar-thin gap-1 overflow-x-auto pb-1',
      )}
    >
      {schedules.map((schedule, i) => (
        <ResultItem
          key={schedule.key}
          schedule={schedule}
          rank={i + 1}
          selected={schedule.key === current}
          coursesByCode={coursesByCode}
          selectedCourses={selectedCourses}
          orientation={orientation}
          {...(onSelect ? { onSelect } : {})}
        />
      ))}
    </ol>
  );
}
