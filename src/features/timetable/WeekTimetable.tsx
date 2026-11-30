import { Ban, CircleHelp, Hourglass, Star } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import type { DayOfWeek, Instructor, Term } from '@/engine';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatCourseCode } from '@/data/catalog/search';
import { useKindLabel } from '@/features/course-selection/kindLabel';
import { useSectionChoice } from '@/features/course-selection/useSectionChoice';
import type { ResolvedCourse } from '@/features/schedule-results/resolveSchedule';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { courseColorStyle } from '@/lib/courseColor';
import type { BlockedTime } from '@/lib/settings/settings';
import { EventDetails } from './EventDetails';
import { eventsOf, type TimetableEvent } from './events';
import { assignLanes, gridRange } from './layout';

const STATUS_ICON = { waitlist: Hourglass, closed: Ban, unknown: CircleHelp, cancelled: Ban } as const;

function EventBlock({ event, compact }: { event: TimetableEvent; compact: boolean }) {
  const { t } = useI18n();
  const preferred = useSectionChoice(event.course.code, event.section.id) === 'preferred';
  const { meeting, section, course } = event;
  const duration = meeting.end - meeting.start;
  const status = section.availability.status;
  const StatusIcon = status === 'open' ? null : STATUS_ICON[status];
  const showDetails = duration >= 75 && !compact;
  const week =
    meeting.weekPattern === 'odd'
      ? t('sections.oddWeeks')
      : meeting.weekPattern === 'even'
        ? t('sections.evenWeeks')
        : null;

  const icons = (
    <>
      {preferred ? <Star aria-hidden className="size-3 shrink-0 opacity-70" /> : null}
      {StatusIcon ? <StatusIcon aria-hidden className="size-3 shrink-0 opacity-80" /> : null}
    </>
  );

  return (
    <span
      className={cn(
        'flex h-full flex-col overflow-hidden py-1 text-left leading-tight',
        compact ? 'px-[3px]' : 'px-1.5',
      )}
    >
      <span className="flex items-center gap-1">
        <span
          className={cn(
            'truncate font-condensed font-semibold',
            compact ? 'text-[0.6875rem] tracking-[-0.02em]' : 'text-sm',
          )}
        >
          {formatCourseCode(course.code)}
        </span>
        {/* Narrow columns keep the full course code on the first line; icons move down. */}
        {compact ? null : icons}
      </span>
      <span
        className={cn('flex items-center gap-1 font-condensed opacity-80', compact ? 'text-2xs' : 'text-xs')}
      >
        <span className="truncate">
          {section.kind} {section.code}
        </span>
        {compact ? icons : null}
      </span>
      {showDetails && meeting.location ? (
        <span className="truncate text-2xs opacity-75">
          {meeting.location.building} {meeting.location.room}
        </span>
      ) : null}
      {week && duration >= 50 ? (
        <span className="truncate text-2xs font-medium opacity-80">{week}</span>
      ) : null}
    </span>
  );
}

function EventButton({
  event,
  style,
  compact,
  onOpenSheet,
  instructors,
  term,
  isDesktop,
}: {
  event: TimetableEvent;
  style: CSSProperties;
  compact: boolean;
  onOpenSheet: (event: TimetableEvent) => void;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
  isDesktop: boolean;
}) {
  const { t, dayName, formatTime } = useI18n();
  const kindLabel = useKindLabel();
  const { meeting, section, course } = event;
  // Visible text stays the start of the accessible name (WCAG 2.5.3); day, time and room are
  // appended for screen readers.
  const srDetails = t('timetable.eventDetails', {
    kind: kindLabel(section.kind),
    day: dayName(meeting.day),
    start: formatTime(meeting.start),
    end: formatTime(meeting.end),
    room: meeting.location
      ? t('timetable.roomSuffix', { room: `${meeting.location.building} ${meeting.location.room}` })
      : '',
  });
  const content = (
    <>
      <EventBlock event={event} compact={compact} />
      <span className="sr-only">{srDetails}</span>
    </>
  );
  const blockStyle = { ...courseColorStyle(event.colorIndex), ...style };
  const className =
    'course-tint course-ink absolute overflow-hidden rounded-[5px] border-l-[3px] border-[var(--course-bar)] text-left shadow-[0_0_0_1px_var(--surface)] transition-[filter] hover:brightness-[0.97] focus-visible:z-20 dark:hover:brightness-110';

  if (!isDesktop) {
    return (
      <button type="button" style={blockStyle} className={className} onClick={() => onOpenSheet(event)}>
        {content}
      </button>
    );
  }
  return (
    <Popover>
      <PopoverTrigger style={blockStyle} className={className}>
        {content}
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        className="w-[22rem]"
        aria-label={`${formatCourseCode(course.code)} ${section.code}`}
      >
        <EventDetails data={event} instructors={instructors} term={term} />
      </PopoverContent>
    </Popover>
  );
}

const HOUR_HEIGHT = { desktop: 52, mobile: 44 } as const;

/**
 * Weekly grid with time-accurate positioning. Each day is a list so screen readers get a structured
 * reading order (day, then classes in time order) instead of a visual-only canvas.
 */
export function WeekTimetable({
  courses,
  blockedTimes,
  instructors,
  term,
}: {
  courses: readonly ResolvedCourse[];
  blockedTimes: readonly BlockedTime[];
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
}) {
  const { t, dayName, formatTime } = useI18n();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [sheetEvent, setSheetEvent] = useState<TimetableEvent | null>(null);
  const events = useMemo(() => eventsOf(courses), [courses]);
  // One entry can cover several days; the grid draws one block per day.
  const blocks = useMemo(
    () =>
      blockedTimes.flatMap((b) =>
        b.days.map((day) => ({ id: `${b.id}-${day}`, day, start: b.start, end: b.end, label: b.label })),
      ),
    [blockedTimes],
  );
  const range = useMemo(
    () =>
      gridRange(
        events.map((e) => e.meeting),
        blocks,
      ),
    [events, blocks],
  );
  const hourHeight = isDesktop ? HOUR_HEIGHT.desktop : HOUR_HEIGHT.mobile;
  const hours = Array.from({ length: range.endHour - range.startHour }, (_, i) => range.startHour + i);
  const gridStart = range.startHour * 60;
  const totalMinutes = (range.endHour - range.startHour) * 60;
  const pct = (m: number) => `${((m - gridStart) / totalMinutes) * 100}%`;
  const compact = !isDesktop;

  const byDay = (day: DayOfWeek) =>
    assignLanes(
      events.filter((e) => e.meeting.day === day),
      (e) => e.meeting,
    );

  return (
    <div role="group" aria-label={t('timetable.label')} className="select-none">
      <div
        className="grid"
        style={{
          gridTemplateColumns: `${isDesktop ? '2.75rem' : '2.25rem'} repeat(${range.days.length}, minmax(0, 1fr))`,
        }}
      >
        <div aria-hidden className="sticky top-0 z-10 border-b border-line bg-surface" />
        {range.days.map((day) => (
          <div
            key={day}
            aria-hidden
            className="sticky top-0 z-10 border-b border-l border-line bg-surface py-1.5 text-center text-xs font-medium text-ink-2"
          >
            <span className="hidden sm:inline">{dayName(day, 'short')}</span>
            <span className="sm:hidden">{dayName(day, 'narrow')}</span>
          </div>
        ))}

        <div aria-hidden className="relative" style={{ height: hours.length * hourHeight }}>
          {hours.map((h, i) => (
            <span
              key={h}
              className={cn(
                'tabular absolute right-1.5 -translate-y-1/2 whitespace-nowrap text-ink-3',
                isDesktop ? 'text-2xs' : 'right-1 text-[0.625rem]',
              )}
              style={{ top: i * hourHeight }}
            >
              {i === 0 ? '' : formatTime(h * 60).replace(':00', '')}
            </span>
          ))}
        </div>

        {range.days.map((day) => {
          const dayBlocks = blocks.filter((b) => b.day === day);
          const positioned = byDay(day);
          return (
            <div
              key={day}
              className="relative border-l border-line"
              style={{
                height: hours.length * hourHeight,
                backgroundImage: `repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px ${hourHeight}px)`,
              }}
            >
              <h3 className="sr-only">{dayName(day)}</h3>
              {dayBlocks.map((b) => (
                <div
                  key={b.id}
                  className="hatched absolute inset-x-0 border-y border-dashed border-line-strong"
                  style={{
                    top: pct(Math.max(b.start, gridStart)),
                    bottom: `calc(100% - ${pct(Math.min(b.end, gridStart + totalMinutes))})`,
                  }}
                >
                  <span className="block truncate px-1 pt-0.5 text-2xs text-ink-3">
                    {b.label || t('timetable.blocked')}
                  </span>
                </div>
              ))}
              <ul aria-label={dayName(day)}>
                {positioned.map(({ item, lane, lanes }) => {
                  const width = 100 / lanes;
                  return (
                    <li key={item.id}>
                      <EventButton
                        event={item}
                        compact={compact || lanes > 1}
                        isDesktop={isDesktop}
                        instructors={instructors}
                        term={term}
                        onOpenSheet={setSheetEvent}
                        style={{
                          top: pct(item.meeting.start),
                          height: `calc(${((item.meeting.end - item.meeting.start) / totalMinutes) * 100}% - 2px)`,
                          left: `calc(${lane * width}% + 2px)`,
                          width: `calc(${width}% - 4px)`,
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      {!isDesktop ? (
        <Dialog open={sheetEvent !== null} onOpenChange={(open) => !open && setSheetEvent(null)}>
          {sheetEvent ? (
            <SheetContent closeLabel={t('timetable.close')} aria-describedby={undefined}>
              <EventDetails data={sheetEvent} instructors={instructors} term={term} inDialog />
            </SheetContent>
          ) : null}
        </Dialog>
      ) : null}
    </div>
  );
}

/** Sections with no place on the grid (asynchronous or not yet scheduled), listed below it. */
export function UnscheduledList({ courses }: { courses: readonly ResolvedCourse[] }) {
  const { t } = useI18n();
  const items = courses.flatMap((rc) =>
    rc.sections
      .filter((s) => s.meetings.some((m) => m.type !== 'timed'))
      .map((s) => ({ rc, section: s, tba: s.meetings.some((m) => m.type === 'tba') })),
  );
  if (items.length === 0) return null;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <h3 className="mb-1.5 text-xs font-medium text-ink-2">{t('timetable.notOnGrid')}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {items.map(({ rc, section, tba }) => (
          <li
            key={section.id}
            style={courseColorStyle(rc.colorIndex)}
            className={cn(
              'course-tint course-ink rounded-md border-l-[3px] border-[var(--course-bar)] px-2 py-1 text-xs',
            )}
          >
            <span className="font-condensed font-semibold">{formatCourseCode(rc.course.code)}</span>{' '}
            {section.kind} {section.code}
            <span className="ml-1.5 opacity-80">{tba ? t('sections.tba') : t('sections.async')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
