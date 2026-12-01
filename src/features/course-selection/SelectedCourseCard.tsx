import { ArrowUpRight, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import type { Course, Instructor, Term } from '@/engine';
import { Button } from '@/components/ui/button';
import { formatCourseCode } from '@/data/catalog/search';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { courseColorStyle } from '@/lib/courseColor';
import { SectionBrowser } from './SectionBrowser';

export function SelectedCourseCard({
  course,
  colorIndex,
  optionCount,
  instructors,
  term,
  onRemove,
}: {
  course: Course;
  colorIndex: number;
  /** Options left after hard constraints, from the latest solve; null while unknown. */
  optionCount: number | null;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
  onRemove: () => void;
}) {
  const { t, tn } = useI18n();
  const [open, setOpen] = useState(false);
  const code = formatCourseCode(course.code);
  const panelId = `sections-${course.code}`;

  return (
    <li
      style={courseColorStyle(colorIndex)}
      className="group relative rounded-md border border-line bg-surface"
    >
      <span aria-hidden className="course-bar absolute inset-y-2 left-0 w-[3px] rounded-r-full" />
      <div className="flex items-start gap-1 py-2 pr-1 pl-3">
        <div className="flex min-w-0 flex-1 flex-col items-start">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
            className="flex w-full min-w-0 items-start gap-1.5 rounded-sm text-left"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                'mt-0.5 size-4 shrink-0 text-ink-3 transition-transform duration-150',
                open && 'rotate-90',
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="tabular font-condensed text-md font-semibold text-ink">{code}</span>
                {course.credits !== null ? (
                  <span className="tabular text-xs text-ink-3">{tn('courses.credits', course.credits)}</span>
                ) : null}
              </span>
              <span className="block truncate text-sm text-ink-2">{course.title}</span>
              {optionCount !== null ? (
                <span
                  className={cn(
                    'tabular mt-0.5 block text-xs',
                    optionCount === 0 ? 'font-medium text-bad' : 'text-ink-3',
                  )}
                >
                  {optionCount === 0 ? t('courses.noOptions') : tn('courses.options', optionCount)}
                </span>
              ) : null}
            </span>
          </button>
          {course.gradesUrl ? (
            // Indented to line up with the course title, past the chevron.
            <a
              href={course.gradesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 ml-[22px] inline-flex items-center gap-0.5 rounded-sm text-xs text-ink-3 underline-offset-2 hover:text-ink hover:underline"
            >
              {t('courses.pastGrades')}
              <span className="sr-only"> {t('courses.pastGradesSource', { code })}</span>
              <ArrowUpRight aria-hidden className="size-3" />
            </a>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('courses.remove', { code })}
          onClick={onRemove}
          className="text-ink-3 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X aria-hidden />
        </Button>
      </div>
      {open ? (
        <div id={panelId} className="border-t border-line px-3 pb-2">
          <SectionBrowser course={course} instructors={instructors} term={term} />
        </div>
      ) : null}
    </li>
  );
}
