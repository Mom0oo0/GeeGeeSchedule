import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { UnscheduledList, WeekTimetable } from '@/features/timetable/WeekTimetable';
import { useI18n } from '@/i18n';
import { useResultsStore } from '@/stores/resultsStore';
import { useCurrentSchedule, useLatestResult, useLoadedTerm, useSelectedCourses } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { NoSchedules } from './NoSchedules';
import { resolveSchedule, scheduleStats } from './resolveSchedule';
import { ScheduleStatsStrip } from './ScheduleStatsStrip';
import { ScoreBadge } from './ScoreBreakdown';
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

/** Header, stats and timetable for the schedule being viewed, plus every non-result state. */
export function ScheduleView({ showStatus = true }: { showStatus?: boolean }) {
  const { t } = useI18n();
  const term = useLoadedTerm();
  const selected = useSelectedCourses();
  const blockedTimes = useWorkspaceStore((s) => s.settings.blockedTimes);
  const solver = useResultsStore((s) => s.solver);
  const select = useResultsStore((s) => s.selectSchedule);
  const setSolver = useResultsStore((s) => s.setSolver);
  const result = useLatestResult();
  const { schedule, index, total } = useCurrentSchedule();

  const resolved = useMemo(
    () => (schedule && term ? resolveSchedule(schedule, term.coursesByCode, selected) : null),
    [schedule, term, selected],
  );
  const stats = useMemo(
    () => (resolved && term ? scheduleStats(resolved, term.instructorsById) : null),
    [resolved, term],
  );
  const schedules = result?.schedules ?? [];
  const go = (delta: number) => {
    const next = schedules[(index + delta + schedules.length) % Math.max(1, schedules.length)];
    if (next) select(next.key);
  };
  useArrowKeyNavigation(
    () => go(-1),
    () => go(1),
  );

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
            blockedTimes={blockedTimes}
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

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('results.previous')}
            disabled={total < 2}
            onClick={() => go(-1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <h2
            className="tabular min-w-[8.5rem] text-center text-md font-semibold text-ink"
            aria-live="polite"
          >
            {total > 0 ? t('results.scheduleOf', { rank: index + 1, total }) : t('results.heading')}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('results.next')}
            disabled={total < 2}
            onClick={() => go(1)}
          >
            <ChevronRight aria-hidden />
          </Button>
          {schedule ? <ScoreBadge score={schedule.score} /> : null}
        </div>
        {showStatus ? <SolverStatus /> : null}
      </div>

      {result?.status === 'infeasible' ? (
        <NoSchedules diagnostics={result.diagnostics} />
      ) : result?.status === 'stopped' ? (
        <p role="status" className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
          {t('results.statusStopped')}
        </p>
      ) : null}

      {stats ? <ScheduleStatsStrip stats={stats} /> : null}

      <div className="rounded-lg border border-line bg-surface p-1.5 sm:p-2">
        <WeekTimetable
          courses={resolved?.courses ?? []}
          blockedTimes={blockedTimes}
          instructors={term?.instructorsById ?? {}}
          term={term?.dataset.term ?? null}
        />
        {resolved ? <UnscheduledList courses={resolved.courses} /> : null}
      </div>
    </div>
  );
}
