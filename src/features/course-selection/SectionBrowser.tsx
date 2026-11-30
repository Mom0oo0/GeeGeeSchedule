import { Star, TriangleAlert } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import type { Component, Course, Instructor, Section, Term } from '@/engine';
import { AvailabilityBadge } from '@/features/availability/AvailabilityBadge';
import { useI18n, type MessageKey } from '@/i18n';
import { cn } from '@/lib/cn';
import type { SectionChoice } from '@/lib/settings/settings';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { InstructorLine } from './InstructorLine';
import { useKindLabel } from './kindLabel';
import { MeetingList } from './MeetingList';
import { useSectionChoice, type ChoiceValue } from './useSectionChoice';

const LANGUAGE_KEY: Record<Section['language'], MessageKey> = {
  en: 'courses.languageEn',
  fr: 'courses.languageFr',
  bilingual: 'courses.languageBilingual',
};
// Shown only when the data source says how a section is taught.
const DELIVERY_KEY: Partial<Record<Section['delivery'], MessageKey>> = {
  'in-person': 'sections.inPerson',
  online: 'sections.online',
  hybrid: 'sections.hybrid',
};

const CHOICES: readonly ChoiceValue[] = ['included', 'preferred', 'removed'];

/**
 * The one decision a student makes about a section: use it like any other, rank schedules with it
 * first, or never use it. Three exclusive states, so it is a single control rather than two toggles.
 */
export function SectionChoiceControl({ courseCode, section }: { courseCode: string; section: Section }) {
  const { t } = useI18n();
  const value = useSectionChoice(courseCode, section.id);
  const setChoice = useWorkspaceStore((s) => s.setSectionChoice);

  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) setChoice(courseCode, section.id, next === 'included' ? null : (next as SectionChoice));
      }}
      aria-label={t('sections.choiceLabel', { code: section.code })}
      className="inline-flex w-full rounded-md bg-surface-2 p-0.5"
    >
      {CHOICES.map((choice) => (
        <ToggleGroup.Item
          key={choice}
          value={choice}
          className={cn(
            'inline-flex h-6 flex-1 items-center justify-center gap-1 rounded-[5px] px-2 text-xs font-medium whitespace-nowrap text-ink-2 transition-colors hover:text-ink',
            'data-[state=on]:bg-raised data-[state=on]:shadow-[0_1px_2px_rgb(0_0_0/0.1)]',
            choice === 'preferred'
              ? 'data-[state=on]:text-accent-text'
              : choice === 'removed'
                ? 'data-[state=on]:text-bad'
                : 'data-[state=on]:text-ink',
          )}
        >
          {choice === 'preferred' ? <Star aria-hidden className="size-3" /> : null}
          {t(`sections.choice.${choice}`)}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

function SectionRow({
  courseCode,
  section,
  instructors,
  term,
}: {
  courseCode: string;
  section: Section;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
}) {
  const { t } = useI18n();
  const choice = useSectionChoice(courseCode, section.id);
  const removed = choice === 'removed';
  const { reservedSeats, restrictions } = section.availability;
  const reserved = (reservedSeats !== null && reservedSeats > 0) || restrictions.length > 0;

  return (
    <li className="flex flex-col gap-2 border-t border-line py-2.5 first:border-t-0">
      <div className={cn('flex flex-col gap-1.5', removed && 'opacity-55')}>
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className={cn('tabular font-condensed font-semibold text-ink', removed && 'line-through')}>
              {section.code}
            </span>
            <span className="truncate text-xs text-ink-3">
              {[LANGUAGE_KEY[section.language], DELIVERY_KEY[section.delivery]]
                .flatMap((key) => (key ? [t(key)] : []))
                .join(', ')}
            </span>
          </div>
          <AvailabilityBadge availability={section.availability} />
        </div>
        {reserved ? (
          <p className="flex items-start gap-1 text-2xs text-warn">
            <TriangleAlert aria-hidden className="mt-px size-3 shrink-0" />
            {t('availability.reservedWarning')}
          </p>
        ) : null}
        <MeetingList meetings={section.meetings} term={term} />
        {section.instructorIds.length === 0 ? (
          <p className="text-xs text-ink-3">{t('sections.noInstructor')}</p>
        ) : (
          section.instructorIds.map((id) => (
            <InstructorLine key={id} instructorId={id} instructor={instructors[id]} />
          ))
        )}
      </div>
      <SectionChoiceControl courseCode={courseCode} section={section} />
    </li>
  );
}

interface SharedComponent {
  readonly component: Component;
  readonly groupIds: readonly string[];
}

/**
 * Components listed in more than one group with exactly the same sections, for example labs that
 * are open to every lecture group. They are shown once, apart from the groups.
 */
function sharedComponents(course: Course): SharedComponent[] {
  const bySignature = new Map<string, { component: Component; groupIds: string[] }>();
  for (const group of course.sectionGroups) {
    for (const component of group.components) {
      const signature = `${component.kind}:${component.sections.map((s) => s.id).join(',')}`;
      const entry = bySignature.get(signature);
      if (entry) entry.groupIds.push(group.id);
      else bySignature.set(signature, { component, groupIds: [group.id] });
    }
  }
  return [...bySignature.values()].filter((entry) => entry.groupIds.length > 1);
}

function ComponentBlock({
  courseCode,
  component,
  instructors,
  term,
}: {
  courseCode: string;
  component: Component;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
}) {
  const kindLabel = useKindLabel();
  return (
    <div className="mb-2 rounded-md border border-line px-2.5">
      <h5 className="pt-2 text-xs font-medium text-ink-3">{kindLabel(component.kind)}</h5>
      <ul>
        {component.sections.map((section) => (
          <SectionRow
            key={section.id}
            courseCode={courseCode}
            section={section}
            instructors={instructors}
            term={term}
          />
        ))}
      </ul>
    </div>
  );
}

/** Every section of a course, grouped as uOttawa publishes them: group letter, then component. */
export function SectionBrowser({
  course,
  instructors,
  term,
}: {
  course: Course;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
}) {
  const { t } = useI18n();
  const shared = sharedComponents(course);
  const isShared = (component: Component) => shared.some((entry) => entry.component === component);
  const allGroups = course.sectionGroups.length;
  return (
    <div className="flex flex-col gap-3 pt-2">
      <p className="text-xs text-ink-3">{t('sections.hint')}</p>
      {course.sectionGroups.map((group) => {
        // A shared component is one object listed in several groups; show only the group's own here.
        const own = group.components.filter(
          (component) =>
            !shared.some(
              (entry) =>
                entry.component.kind === component.kind &&
                entry.groupIds.includes(group.id) &&
                entry.component.sections.length === component.sections.length &&
                entry.component.sections.every((s, i) => s.id === component.sections[i]?.id),
            ) && !isShared(component),
        );
        if (own.length === 0) return null;
        return (
          <section key={group.id} aria-label={t('sections.group', { id: group.id })}>
            <h4 className="mb-1 text-xs font-semibold text-ink-2">{t('sections.group', { id: group.id })}</h4>
            {own.map((component) => (
              <ComponentBlock
                key={component.kind}
                courseCode={course.code}
                component={component}
                instructors={instructors}
                term={term}
              />
            ))}
          </section>
        );
      })}
      {shared.map(({ component, groupIds }) => {
        const label =
          groupIds.length === allGroups
            ? t('sections.sharedAll')
            : t('sections.sharedSome', { ids: groupIds.join(', ') });
        return (
          <section key={`${component.kind}-${groupIds.join('')}`} aria-label={label}>
            <h4 className="mb-1 text-xs font-semibold text-ink-2">{label}</h4>
            <ComponentBlock
              courseCode={course.code}
              component={component}
              instructors={instructors}
              term={term}
            />
          </section>
        );
      })}
    </div>
  );
}
