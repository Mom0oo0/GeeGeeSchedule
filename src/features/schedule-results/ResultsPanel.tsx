import { Hourglass } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Course, Schedule } from '@/engine';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { useI18n, type MessageKey } from '@/i18n';
import { cn } from '@/lib/cn';
import { toEngineInputs } from '@/lib/settings/settings';
import type { SelectedCourse } from '@/stores/persistence';
import { useResultsStore, type ScheduleList } from '@/stores/resultsStore';
import { useCurrentSchedule, useLatestResult, useLoadedTerm, useSelectedCourses } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { resolveSchedule, waitlistedSections } from './resolveSchedule';
import { ScheduleFingerprint } from './ScheduleFingerprint';

/** How many of the full list are rendered at a time; more are added on request. */
const PAGE_SIZE = 40;

type OrderKey = 'd' | 'g' | 'p' | 'dg' | 'dp' | 'pg' | 'dpg';

/** Which sentence describes the current ranking order, or null when nothing is being ranked. */
function useRankingOrderKey(): OrderKey | null {
  const settings = useWorkspaceStore((s) => s.settings);
  const selected = useSelectedCourses();
  return useMemo(() => {
    const { preferences } = toEngineInputs(
      settings,
      selected.map((c) => c.sections),
    );
    const hasPreferences =
      preferences.preferredStart !== null ||
      preferences.preferredEnd !== null ||
      preferences.preferredDaysOff.length > 0 ||
      preferences.preferredSectionIds.length > 0;
    const key =
      (preferences.goals.fewerDays ? 'd' : '') +
      (hasPreferences ? 'p' : '') +
      (preferences.goals.compactDays ? 'g' : '');
    return key === '' ? null : (key as OrderKey);
  }, [settings, selected]);
}

function ScheduleItem({
  schedule,
  list,
  rank,
  showRankTag,
  selected,
  coursesByCode,
  selectedCourses,
  strip,
  onSelect,
}: {
  schedule: Schedule;
  list: ScheduleList;
  /** Position among the top picks, when the schedule is one. */
  rank: number | null;
  /** In the full list a top pick is tagged; in the ranked list its position is the leading number. */
  showRankTag: boolean;
  selected: boolean;
  coursesByCode: ReadonlyMap<string, Course>;
  selectedCourses: readonly SelectedCourse[];
  strip: boolean;
  onSelect?: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const select = useResultsStore((s) => s.selectSchedule);
  const resolved = useMemo(
    () => resolveSchedule(schedule, coursesByCode, selectedCourses),
    [schedule, coursesByCode, selectedCourses],
  );
  const waitlisted = useMemo(() => waitlistedSections(resolved).length > 0, [resolved]);

  return (
    <li className={strip ? 'shrink-0' : undefined}>
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => {
          select(schedule.key, list);
          onSelect?.();
        }}
        className={cn(
          'flex w-full items-center gap-2.5 rounded-md border px-2 py-1.5 text-left transition-colors',
          selected ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2',
          strip && 'w-auto pr-3',
        )}
      >
        {list === 'ranked' && rank !== null ? (
          <span
            className={cn(
              'tabular w-5 shrink-0 text-right text-sm font-semibold',
              selected ? 'text-accent-text' : 'text-ink-3',
            )}
          >
            {rank}
          </span>
        ) : null}
        <ScheduleFingerprint courses={resolved.courses} />
        <span className="flex min-w-0 flex-col">
          <span className="tabular truncate text-sm font-medium text-ink">
            {t('results.schedule', { number: formatNumber(schedule.number) })}
          </span>
          {showRankTag && rank !== null ? (
            <span className="tabular truncate text-xs text-accent-text">
              {t('results.rankTag', { rank })}
            </span>
          ) : null}
          {waitlisted ? (
            <span className="inline-flex items-center gap-1 text-xs text-warn">
              <Hourglass aria-hidden className="size-3 shrink-0" />
              {t('results.waitlistTag')}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

function List({
  schedules,
  list,
  label,
  strip,
  onSelect,
}: {
  schedules: readonly Schedule[];
  list: ScheduleList;
  label: string;
  strip: boolean;
  onSelect?: () => void;
}) {
  const term = useLoadedTerm();
  const result = useLatestResult();
  const selectedCourses = useSelectedCourses();
  const current = useCurrentSchedule();
  const ranks = useMemo(() => new Map(result?.ranked.map((s, i) => [s.key, i + 1])), [result]);
  if (!term) return null;
  const Tag = list === 'ranked' ? 'ol' : 'ul';

  return (
    <Tag
      aria-label={label}
      className={cn(strip ? 'flex scrollbar-thin gap-1 overflow-x-auto pb-1' : 'flex flex-col gap-0.5')}
    >
      {schedules.map((schedule) => (
        <ScheduleItem
          key={schedule.key}
          schedule={schedule}
          list={list}
          rank={ranks.get(schedule.key) ?? null}
          showRankTag={list === 'all'}
          selected={current.list === list && current.schedule?.key === schedule.key}
          coursesByCode={term.coursesByCode}
          selectedCourses={selectedCourses}
          strip={strip}
          {...(onSelect ? { onSelect } : {})}
        />
      ))}
    </Tag>
  );
}

function SectionHeading({ title, detail }: { title: string; detail?: string | null }) {
  return (
    <div className="px-2 pb-1">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {detail ? <p className="text-xs text-ink-3">{detail}</p> : null}
    </div>
  );
}

/**
 * Both ways into the results: a short ranked list to start from, and every valid schedule in its
 * numbered order. `stacked` shows them one above the other (side rail, phone); `strip` shows one
 * horizontal row with a switch (medium screens, above the timetable).
 */
export function ResultsPanel({
  layout,
  onSelect,
}: {
  layout: 'stacked' | 'strip';
  /** Called after a schedule is chosen, e.g. to switch to the timetable on phones. */
  onSelect?: () => void;
}) {
  const { t, tn, formatNumber } = useI18n();
  const result = useLatestResult();
  const orderKey = useRankingOrderKey();
  const current = useCurrentSchedule();
  const [shown, setShown] = useState(PAGE_SIZE);
  const [stripList, setStripList] = useState<ScheduleList | null>(null);

  if (!result || result.schedules.length === 0) return null;
  const { ranked, schedules, totalSchedules } = result;
  const partial = result.status === 'partial';
  const total = formatNumber(totalSchedules);
  const countText = partial
    ? t('results.allCountPartial', { count: total })
    : tn('results.allCount', totalSchedules);
  const topTitle = t(partial ? 'results.topHeadingPartial' : 'results.topHeading', { count: ranked.length });
  const orderText = orderKey ? t(`results.order.${orderKey}` as MessageKey) : null;
  const limitNote =
    totalSchedules > schedules.length
      ? t('results.listedLimit', { listed: formatNumber(schedules.length) })
      : null;
  const visible = schedules.slice(0, shown);
  const remaining = schedules.length - visible.length;
  const more = remaining > 0 && (
    <Button
      size="sm"
      variant="secondary"
      className={layout === 'strip' ? 'shrink-0 self-center' : 'mx-2 mt-1.5 self-start'}
      onClick={() => setShown((n) => n + PAGE_SIZE)}
    >
      {t('results.showMore', { count: Math.min(PAGE_SIZE, remaining) })}
    </Button>
  );

  if (layout === 'strip') {
    const active: ScheduleList = ranked.length === 0 ? 'all' : (stripList ?? current.list);
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {ranked.length > 0 ? (
            <Segmented<ScheduleList>
              size="sm"
              className="w-auto"
              label={t('results.listSwitch')}
              value={active}
              onChange={setStripList}
              options={[
                { value: 'ranked', label: t('results.topTab', { count: ranked.length }) },
                { value: 'all', label: t('results.allTab') },
              ]}
            />
          ) : null}
          <p className="text-xs text-ink-3">{active === 'ranked' ? orderText : countText}</p>
        </div>
        <div className="flex gap-1">
          <div className="min-w-0 flex-1">
            <List
              schedules={active === 'ranked' ? ranked : visible}
              list={active}
              label={t(active === 'ranked' ? 'results.rankedLabel' : 'results.allLabel')}
              strip
              {...(onSelect ? { onSelect } : {})}
            />
          </div>
          {active === 'all' ? more : null}
        </div>
        {active === 'all' && limitNote ? <p className="text-xs text-ink-3">{limitNote}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col">
        {ranked.length > 0 ? (
          <>
            <SectionHeading title={topTitle} detail={orderText} />
            <List
              schedules={ranked}
              list="ranked"
              label={t('results.rankedLabel')}
              strip={false}
              {...(onSelect ? { onSelect } : {})}
            />
          </>
        ) : (
          <SectionHeading title={t('results.topEmptyTitle')} detail={t('results.topEmptyBody')} />
        )}
      </section>
      <section className="flex flex-col border-t border-line pt-3">
        <SectionHeading title={t('results.allHeading')} detail={countText} />
        <List
          schedules={visible}
          list="all"
          label={t('results.allLabel')}
          strip={false}
          {...(onSelect ? { onSelect } : {})}
        />
        {more}
        {limitNote ? <p className="px-2 pt-2 text-xs text-ink-3">{limitNote}</p> : null}
      </section>
    </div>
  );
}
