import { TriangleAlert } from 'lucide-react';
import type { Course, Instructor, Section, Term } from '@/engine';
import { DialogTitle } from '@/components/ui/dialog';
import { formatCourseCode } from '@/data/catalog/search';
import { AvailabilityBadge } from '@/features/availability/AvailabilityBadge';
import { InstructorLine } from '@/features/course-selection/InstructorLine';
import { useKindLabel } from '@/features/course-selection/kindLabel';
import { MeetingList } from '@/features/course-selection/MeetingList';
import { SectionChoiceControl } from '@/features/course-selection/SectionBrowser';
import { useI18n } from '@/i18n';
import { courseColorStyle } from '@/lib/courseColor';

export interface EventDetailsData {
  readonly course: Course;
  readonly section: Section;
  readonly colorIndex: number;
}

/** Section inspector shared by the desktop popover and the mobile sheet. */
export function EventDetails({
  data,
  instructors,
  term,
  inDialog = false,
}: {
  data: EventDetailsData;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
  /** Inside a dialog the heading doubles as the dialog's accessible title. */
  inDialog?: boolean;
}) {
  const Title = inDialog ? DialogTitle : 'h3';
  const { t, formatDateTime } = useI18n();
  const kindLabel = useKindLabel();
  const { course, section, colorIndex } = data;
  const a = section.availability;
  const reserved = a.reservedSeats !== null && a.reservedSeats > 0;

  return (
    <div style={courseColorStyle(colorIndex)} className="flex flex-col gap-3">
      <div className="flex items-start gap-2.5 pr-8">
        <span aria-hidden className="course-bar mt-1 h-8 w-1 shrink-0 rounded-full" />
        <div className="min-w-0">
          <Title className="tabular font-condensed text-lg font-semibold text-ink">
            {formatCourseCode(course.code)}{' '}
            <span className="font-sans text-sm font-medium text-ink-2">
              {kindLabel(section.kind)} {section.code}
            </span>
          </Title>
          <p className="text-sm text-ink-2">{course.title}</p>
        </div>
      </div>

      <MeetingList meetings={section.meetings} term={term} />

      {section.meetings.some((m) => m.type === 'tba') ? (
        <p className="flex gap-1.5 rounded-md bg-warn-soft px-2 py-1.5 text-xs text-warn">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0 translate-y-px" />
          {t('timetable.tbaWarning')}
        </p>
      ) : null}

      <div className="flex flex-col gap-1">
        {section.instructorIds.length === 0 ? (
          <p className="text-sm text-ink-3">{t('sections.noInstructor')}</p>
        ) : (
          section.instructorIds.map((id) => (
            <InstructorLine key={id} instructorId={id} instructor={instructors[id]} />
          ))
        )}
      </div>

      <div className="flex flex-col gap-1 rounded-md bg-surface-2 px-2.5 py-2">
        <AvailabilityBadge availability={a} />
        {reserved || a.restrictions.length > 0 ? (
          <p className="text-xs text-ink-2">{t('availability.reservedWarning')}</p>
        ) : null}
        {a.restrictions.map((r) => (
          <p key={r} className="text-xs text-ink-3">
            {r}
          </p>
        ))}
        <p className="text-2xs text-ink-3">
          {t('availability.updated', { date: formatDateTime(a.updatedAt) })}
        </p>
      </div>

      <SectionChoiceControl courseCode={course.code} section={section} />
    </div>
  );
}
