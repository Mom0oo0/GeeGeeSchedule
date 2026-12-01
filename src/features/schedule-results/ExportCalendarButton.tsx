import { CalendarPlus } from 'lucide-react';
import type { Instructor, Term } from '@/engine';
import { Button } from '@/components/ui/button';
import { formatCourseCode } from '@/data/catalog/search';
import { useKindLabel } from '@/features/course-selection/kindLabel';
import { useI18n } from '@/i18n';
import { scheduleToIcs } from '@/lib/calendar/ics';
import type { ResolvedSchedule } from './resolveSchedule';

function download(fileName: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The download starts from the link's click; the address is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Saves the schedule on screen as a calendar file for Google Calendar, Apple Calendar or Outlook. */
export function ExportCalendarButton({
  resolved,
  term,
  instructors,
}: {
  resolved: ResolvedSchedule;
  term: Term;
  instructors: Readonly<Record<string, Instructor>>;
}) {
  const { t } = useI18n();
  const kindLabel = useKindLabel();
  return (
    <Button
      size="sm"
      onClick={() =>
        download(
          `${term.id}-schedule-${resolved.schedule.number}.ics`,
          scheduleToIcs({
            term,
            courses: resolved.courses,
            instructors,
            formatCourseCode,
            kindLabel,
            now: new Date(),
          }),
          'text/calendar;charset=utf-8',
        )
      }
    >
      <CalendarPlus aria-hidden />
      {t('results.exportCalendar')}
    </Button>
  );
}
