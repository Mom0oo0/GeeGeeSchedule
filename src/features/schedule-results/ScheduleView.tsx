import { ChevronLeft, ChevronRight, Hourglass, RotateCw } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import type { RankMeasures } from '@/engine';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { formatCourseCode } from '@/data/catalog/search';
import { UnscheduledList, WeekTimetable } from '@/features/timetable/WeekTimetable';
import { useI18n } from '@/i18n';
import type { ScheduleSettings } from '@/lib/settings/settings';
import { useResultsStore, type ScheduleList } from '@/stores/resultsStore';
import { useCurrentSchedule, useLatestResult, useLoadedTerm, useSelectedCourses } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { ExportCalendarButton } from './ExportCalendarButton';
import { fullSections, resolveSchedule, type ResolvedSchedule } from './resolveSchedule';
import { SolverStatus } from './SolverStatus';

function useArrowKeyNavigation(onPrev: () => void, onNext: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [role="slider"], [role="combobox"], [role="menu"], [role="dialog"]',
        )
      )
        return;
      if (event.key === '[' || (event.key === 'ArrowLeft' && event.altKey)) onPrev();
      if (event.key === ']' || (event.key === 'ArrowRight' && event.altKey)) onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPrev, onNext]);
}

/**
 * The two things about a schedule that the grid alone does not say: which sections are full,
 * and which of the student's preferences it does not meet. Everything else is visible on the grid.
 */
function ScheduleNotes({
  resolved,
  measures,
  settings,
}: {
  resolved: ResolvedSchedule;
  measures: RankMeasures | null;
  settings: ScheduleSettings;
}) {
  const { t, formatTime } = useI18n();
  const full = fullSections(resolved);
  const misses: string[] = [];
  if (measures) {
    if (measures.earlyStartDays > 0)
      misses.push(t('results.misses.early', { time: formatTime(settings.startTime.minutes) }));
    if (measures.lateEndDays > 0)
      misses.push(t('results.misses.late', { time: formatTime(settings.endTime.minutes) }));
    if (measures.daysOffBroken > 0) misses.push(t('results.misses.dayOff'));
    if (measures.sectionMisses > 0) misses.push(t('results.misses.section'));
  }
  if (full.length === 0 && misses.length === 0) return null;

  return (
    <div className="flex flex-col gap-1 text-sm">
      {full.length > 0 ? (
        <p className="flex items-start gap-1.5 text-warn">
          <Hourglass aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t('results.fullNote', {
            sections: full
              .map(
                ({ course, section }) => `${formatCourseCode(course.code)} ${section.kind} ${section.code}`,
              )
              .join(', '),
          })}
        </p>
      ) : null}
      {misses.length > 0 ? (
        <p className="text-ink-2">
          <span className="font-medium text-ink">{t('results.notMet')}</span> {misses.join(', ')}.
        </p>
      ) : null}
    </div>
  );
}

/** Header, notes and timetable for the schedule being viewed, plus every non-result state. */
export function ScheduleView({
  showStatus = true,
  showListSwitch = false,
}: {
  showStatus?: boolean;
  /** Offer the choice between stepping through the top picks and through every schedule. */
  showListSwitch?: boolean;
}) {
  const { t, tn, formatNumber } = useI18n();
  const term = useLoadedTerm();
  const selected = useSelectedCourses();
  const settings = useWorkspaceStore((s) => s.settings);
  const solver = useResultsStore((s) => s.solver);
  const select = useResultsStore((s) => s.selectSchedule);
  const setSolver = useResultsStore((s) => s.setSolver);
  const result = useLatestResult();
  const current = useCurrentSchedule();
  const { schedule, list, index, listLength } = current;

  const resolved = useMemo(
    () => (schedule && term ? resolveSchedule(schedule, term.coursesByCode, selected) : null),
    [schedule, term, selected],
  );
  const go = (delta: number) => {
    const schedules = list === 'ranked' ? (result?.ranked ?? []) : (result?.schedules ?? []);
    const next = schedules[(index + delta + schedules.length) % Math.max(1, schedules.length)];
    if (next) select(next.key, list);
  };
  useArrowKeyNavigation(
    () => go(-1),
    () => go(1),
  );
  /** Moves to the other list, staying on the schedule in view when that list has it. */
  const switchList = (next: ScheduleList) => {
    const schedules = next === 'ranked' ? (result?.ranked ?? []) : (result?.schedules ?? []);
    const target = schedules.find((s) => s.key === schedule?.key) ?? schedules[0];
    if (target) select(target.key, next);
  };
  const rankedCount = result?.ranked.length ?? 0;

  const hasCourses = selected.some((s) => term?.coursesByCode.has(s.code));

  if (!hasCourses) {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">{t('results.emptyTitle')}</h2>
          <p className="text-sm text-ink-2">{t('results.emptyBody')}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-2">
          <WeekTimetable
            courses={[]}
            blockedTimes={settings.blockedTimes}
            instructors={{}}
            term={term?.dataset.term ?? null}
          />
        </div>
      </div>
    );
  }

  if (solver.status === 'error') {
    return (
      <div
        role="alert"
        className="mx-auto flex max-w-lg flex-col items-start gap-3 rounded-lg border border-line bg-surface p-5"
      >
        <p className="text-sm text-ink">{t('results.error', { message: solver.message })}</p>
        <Button variant="secondary" onClick={() => setSolver({ status: 'idle' })}>
          <RotateCw aria-hidden />
          {t('results.retry')}
        </Button>
      </div>
    );
  }

  const position = !schedule
    ? null
    : current.ranked && list === 'ranked'
      ? t('results.rankOf', { rank: current.ranked.rank, total: result?.ranked.length ?? 0 })
      : result?.status === 'partial'
        ? t('results.allCountPartial', { count: formatNumber(result.totalSchedules) })
        : tn('results.allCount', result?.totalSchedules ?? 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('results.previous')}
            disabled={listLength < 2}
            onClick={() => go(-1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <div className="min-w-[9.5rem] text-center" aria-live="polite">
            <h2 className="tabular text-md leading-tight font-semibold text-ink">
              {schedule
                ? t('results.schedule', { number: formatNumber(schedule.number) })
                : result?.status === 'infeasible'
                  ? t('results.noneFound')
                  : t('results.heading')}
            </h2>
            {position ? <p className="tabular text-xs text-ink-3">{position}</p> : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('results.next')}
            disabled={listLength < 2}
            onClick={() => go(1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        {showListSwitch && schedule && rankedCount > 0 ? (
          <Segmented<ScheduleList>
            size="sm"
            className="w-auto"
            label={t('results.listSwitch')}
            value={list}
            onChange={switchList}
            options={[
              { value: 'ranked', label: t('results.topTab', { count: rankedCount }) },
              { value: 'all', label: t('results.allTab') },
            ]}
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {showStatus ? <SolverStatus /> : null}
          {resolved && term ? (
            <ExportCalendarButton
              resolved={resolved}
              term={term.dataset.term}
              instructors={term.instructorsById}
            />
          ) : null}
        </div>
      </div>

      {result?.status === 'partial' && result.totalSchedules === 0 ? (
        <p role="status" className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
          {t('results.statusNoneYet')}
        </p>
      ) : null}

      {resolved ? (
        <ScheduleNotes
          resolved={resolved}
          measures={current.ranked?.entry.measures ?? null}
          settings={settings}
        />
      ) : null}

      <div className="rounded-lg border border-line bg-surface p-1.5 sm:p-2">
        <WeekTimetable
          courses={resolved?.courses ?? []}
          blockedTimes={settings.blockedTimes}
          instructors={term?.instructorsById ?? {}}
          term={term?.dataset.term ?? null}
        />
        {resolved ? <UnscheduledList courses={resolved.courses} /> : null}
      </div>
    </div>
  );
}
