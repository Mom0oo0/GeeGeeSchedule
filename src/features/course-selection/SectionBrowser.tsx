import { Ban, Lock, LockOpen, TriangleAlert, Undo2 } from 'lucide-react';
import type { Component, Course, Instructor, Section, Term } from '@/engine';
import { Button } from '@/components/ui/button';
import { AvailabilityBadge } from '@/features/availability/AvailabilityBadge';
import { useI18n, type MessageKey } from '@/i18n';
import { cn } from '@/lib/cn';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { InstructorLine } from './InstructorLine';
import { MeetingList } from './MeetingList';

const LANGUAGE_KEY: Record<Section['language'], MessageKey> = {
  en: 'courses.languageEn',
  fr: 'courses.languageFr',
  bilingual: 'courses.languageBilingual',
};
const DELIVERY_KEY: Record<Section['delivery'], MessageKey> = {
  'in-person': 'sections.inPerson',
  online: 'sections.online',
  hybrid: 'sections.hybrid',
};

export function SectionActions({ section, component }: { section: Section; component: Component }) {
  const { t } = useI18n();
  const locked = useWorkspaceStore((s) => s.settings.lockedSectionIds.includes(section.id));
  const excluded = useWorkspaceStore((s) => s.settings.excludedSectionIds.includes(section.id));
  const toggleLock = useWorkspaceStore((s) => s.toggleLock);
  const toggleExclude = useWorkspaceStore((s) => s.toggleExclude);
  const alternatives = component.sections.map((s) => s.id).filter((id) => id !== section.id);

  return (
    <div className="flex gap-1">
      <Button
        size="sm"
        variant={locked ? 'subtle' : 'ghost'}
        aria-pressed={locked}
        onClick={() => toggleLock(section.id, alternatives)}
        className={cn(locked && 'text-accent-text')}
      >
        {locked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
        {locked ? t('sections.unlock') : t('sections.lock')}
      </Button>
      <Button size="sm" variant="ghost" aria-pressed={excluded} onClick={() => toggleExclude(section.id)}>
        {excluded ? <Undo2 aria-hidden /> : <Ban aria-hidden />}
        {excluded ? t('sections.include') : t('sections.exclude')}
      </Button>
    </div>
  );
}

function SectionRow({
  section,
  component,
  instructors,
  term,
}: {
  section: Section;
  component: Component;
  instructors: Readonly<Record<string, Instructor>>;
  term: Term | null;
}) {
  const { t } = useI18n();
  const locked = useWorkspaceStore((s) => s.settings.lockedSectionIds.includes(section.id));
  const excluded = useWorkspaceStore((s) => s.settings.excludedSectionIds.includes(section.id));
  const { reservedSeats, restrictions } = section.availability;
  const reserved = (reservedSeats !== null && reservedSeats > 0) || restrictions.length > 0;

  return (
    <li
      className={cn(
        'flex flex-col gap-1.5 border-t border-line py-2 first:border-t-0',
        excluded && 'opacity-60',
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className={cn('tabular font-condensed font-semibold text-ink', excluded && 'line-through')}>
            {section.code}
          </span>
          <span className="text-xs text-ink-3">
            {t(LANGUAGE_KEY[section.language])}, {t(DELIVERY_KEY[section.delivery])}
          </span>
          {locked ? (
            <span className="inline-flex items-center gap-0.5 text-2xs font-medium text-accent-text">
              <Lock aria-hidden className="size-3" />
              {t('sections.locked')}
            </span>
          ) : null}
          {excluded ? (
            <span className="text-2xs font-medium text-ink-3">{t('sections.excluded')}</span>
          ) : null}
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
      <SectionActions section={section} component={component} />
    </li>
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
  return (
    <div className="flex flex-col gap-3 pt-2">
      <p className="text-xs text-ink-3">{t('sections.lockHint')}</p>
      {course.sectionGroups.map((group) => (
        <section key={group.id} aria-label={t('sections.group', { id: group.id })}>
          <h4 className="mb-1 text-xs font-semibold text-ink-2">{t('sections.group', { id: group.id })}</h4>
          {group.components.map((component) => (
            <div key={component.kind} className="mb-2 rounded-md border border-line px-2.5">
              <h5 className="pt-2 text-xs font-medium text-ink-3">{t(`sections.kind.${component.kind}`)}</h5>
              <ul>
                {component.sections.map((section) => (
                  <SectionRow
                    key={section.id}
                    section={section}
                    component={component}
                    instructors={instructors}
                    term={term}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
