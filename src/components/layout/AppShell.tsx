import { CalendarDays, Layers, ListChecks, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { CoursesPanel } from '@/features/course-selection/CoursesPanel';
import { PreferencesPanel } from '@/features/preferences/PreferencesPanel';
import { ResultsList } from '@/features/schedule-results/ResultsList';
import { ScheduleView } from '@/features/schedule-results/ScheduleView';
import { SolverStatus } from '@/features/schedule-results/SolverStatus';
import { DESKTOP_QUERY, useMediaQuery, WIDE_QUERY } from '@/hooks/useMediaQuery';
import { useI18n, type MessageKey } from '@/i18n';
import { cn } from '@/lib/cn';
import { useResultsStore } from '@/stores/resultsStore';
import { useLatestResult, useLoadedTerm, useSelectedCourses } from '@/stores/selectors';
import { TopBar } from './TopBar';

function Results({ orientation }: { orientation: 'vertical' | 'horizontal' }) {
  const term = useLoadedTerm();
  const result = useLatestResult();
  const selected = useSelectedCourses();
  const selectedKey = useResultsStore((s) => s.selectedKey);
  if (!term || !result || result.schedules.length === 0) return null;
  return (
    <ResultsList
      schedules={result.schedules}
      selectedKey={selectedKey}
      coursesByCode={term.coursesByCode}
      selectedCourses={selected}
      orientation={orientation}
    />
  );
}

function ResultsRail() {
  const { t, tn } = useI18n();
  const result = useLatestResult();
  const count = result?.schedules.length ?? 0;
  return (
    <aside
      aria-label={t('results.heading')}
      className="flex min-h-0 flex-col border-l border-line bg-surface"
    >
      <div className="flex flex-col gap-0.5 border-b border-line px-3 py-2.5">
        <h2 className="text-sm font-semibold text-ink">
          {count > 0 ? tn('results.ranked', count) : t('results.heading')}
        </h2>
        <SolverStatus />
      </div>
      <div className="min-h-0 flex-1 scrollbar-thin overflow-y-auto p-1.5">
        {count > 0 ? (
          <Results orientation="vertical" />
        ) : (
          <p className="px-1.5 py-1 text-xs text-ink-3">{t('results.none')}</p>
        )}
      </div>
    </aside>
  );
}

const PANEL_TABS = [
  { id: 'courses', label: 'nav.courses' },
  { id: 'preferences', label: 'nav.preferences' },
] as const satisfies readonly { id: string; label: MessageKey }[];

function Sidebar() {
  const { t } = useI18n();
  return (
    <Tabs.Root defaultValue="courses" className="flex min-h-0 flex-col border-r border-line bg-surface">
      <Tabs.List aria-label={t('nav.mobileNav')} className="flex shrink-0 gap-4 border-b border-line px-4">
        {PANEL_TABS.map((tab) => (
          <Tabs.Trigger
            key={tab.id}
            value={tab.id}
            className="relative h-10 text-sm font-medium text-ink-3 transition-colors hover:text-ink data-[state=active]:text-ink data-[state=active]:after:absolute data-[state=active]:after:inset-x-0 data-[state=active]:after:-bottom-px data-[state=active]:after:h-0.5 data-[state=active]:after:bg-accent"
          >
            {t(tab.label)}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value="courses" className="min-h-0 flex-1 scrollbar-thin overflow-y-auto p-4">
        <CoursesPanel />
      </Tabs.Content>
      <Tabs.Content value="preferences" className="min-h-0 flex-1 scrollbar-thin overflow-y-auto p-4">
        <PreferencesPanel />
      </Tabs.Content>
    </Tabs.Root>
  );
}

function DesktopWorkspace() {
  const wide = useMediaQuery(WIDE_QUERY);
  return (
    <div
      className={cn(
        'grid min-h-0 flex-1',
        wide ? 'grid-cols-[22rem_minmax(0,1fr)_17.5rem]' : 'grid-cols-[21rem_minmax(0,1fr)]',
      )}
    >
      <Sidebar />
      <main id="timetable" className="min-h-0 scrollbar-thin overflow-y-auto p-4 xl:p-5">
        {!wide ? (
          <div className="mb-3">
            <Results orientation="horizontal" />
          </div>
        ) : null}
        <ScheduleView showStatus={!wide} />
      </main>
      {wide ? <ResultsRail /> : null}
    </div>
  );
}

type MobileTab = 'courses' | 'preferences' | 'schedule' | 'options';
const MOBILE_TABS: readonly { id: MobileTab; label: MessageKey; icon: LucideIcon }[] = [
  { id: 'courses', label: 'nav.courses', icon: ListChecks },
  { id: 'preferences', label: 'nav.preferences', icon: SlidersHorizontal },
  { id: 'schedule', label: 'nav.schedule', icon: CalendarDays },
  { id: 'options', label: 'nav.options', icon: Layers },
];

/** Phones and small tablets get a dedicated layout: one focused screen at a time, nav at the thumb. */
function MobileWorkspace() {
  const { t, tn } = useI18n();
  const [tab, setTab] = useState<MobileTab>('courses');
  const result = useLatestResult();
  const selectSchedule = useResultsStore((s) => s.selectSchedule);
  const count = result?.schedules.length ?? 0;

  const panels: Record<MobileTab, ReactNode> = {
    courses: <CoursesPanel />,
    preferences: <PreferencesPanel />,
    schedule: <ScheduleView />,
    options: (
      <div className="flex flex-col gap-2">
        <h2 className="text-md font-semibold text-ink">
          {count > 0 ? tn('results.ranked', count) : t('results.heading')}
        </h2>
        <SolverStatus />
        {/* Choosing an option jumps straight to its timetable. */}
        <div
          onClickCapture={(e) => {
            if ((e.target as HTMLElement).closest('button')) setTimeout(() => setTab('schedule'), 0);
          }}
        >
          <Results orientation="vertical" />
        </div>
        {count === 0 ? <p className="text-sm text-ink-2">{t('results.emptyBody')}</p> : null}
      </div>
    ),
  };

  return (
    <>
      <main id="timetable" className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-4">
        {panels[tab]}
      </main>
      <nav
        aria-label={t('nav.mobileNav')}
        className="grid shrink-0 grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        {MOBILE_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => {
              setTab(id);
              if (id === 'schedule' && result?.schedules[0] && !useResultsStore.getState().selectedKey) {
                selectSchedule(result.schedules[0].key);
              }
            }}
            className={cn(
              'flex h-14 flex-col items-center justify-center gap-0.5 text-2xs font-medium transition-colors',
              tab === id ? 'text-accent-text' : 'text-ink-3',
            )}
          >
            <Icon aria-hidden className="size-5" />
            {t(label)}
            {id === 'options' && count > 0 ? <span className="sr-only">({count})</span> : null}
          </button>
        ))}
      </nav>
    </>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <a
        href="#timetable"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 text-sm focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('app.skipToTimetable')}
      </a>
      <TopBar />
      {children ?? (isDesktop ? <DesktopWorkspace /> : <MobileWorkspace />)}
    </div>
  );
}
