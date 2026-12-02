import { useMemo } from 'react';
import { SAMPLE_PLANS } from '@/data/mocks/samplePlans';
import { useI18n } from '@/i18n';
import { MAX_SELECTED_COURSES } from '@/stores/persistence';
import { useLatestResult, useSelectedCourses, useTermState } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { CourseSearch } from './CourseSearch';
import { SelectedCourseCard } from './SelectedCourseCard';

const DEVELOPER_URL = 'https://www.linkedin.com/in/mojbbr/';
const REPOSITORY_URL = 'https://github.com/Mom0oo0/GeeGeeSchedule';

/** The GitHub mark; the icon set carries no brand logos. */
function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function CoursesPanel() {
  const { t, tn } = useI18n();
  const termState = useTermState();
  const term = termState.status === 'ready' ? termState.data : null;
  const selected = useSelectedCourses();
  const addCourse = useWorkspaceStore((s) => s.addCourse);
  const removeCourse = useWorkspaceStore((s) => s.removeCourse);
  const replaceCourses = useWorkspaceStore((s) => s.replaceCourses);
  const result = useLatestResult();

  const selectedCodes = useMemo(() => new Set(selected.map((c) => c.code)), [selected]);
  const present = selected.filter((s) => term?.coursesByCode.has(s.code));
  const missing = selected.filter((s) => term && !term.coursesByCode.has(s.code));
  // A total is only meaningful when every selected course publishes its units.
  const units = present.map((s) => term?.coursesByCode.get(s.code)?.credits ?? null);
  const credits = units.every((u) => u !== null) ? units.reduce((sum, u) => sum + u, 0) : null;
  // Sample selections belong to the demo dataset; they are not offered on real data.
  const plans = term?.dataset.synthetic ? SAMPLE_PLANS.filter((p) => p.termId === term.dataset.term.id) : [];
  // optionsPerCourse is in problem order, which is the order of present courses.
  const optionCounts =
    result?.stats.optionsPerCourse.length === present.length ? result.stats.optionsPerCourse : null;
  const full = selected.length >= MAX_SELECTED_COURSES;

  return (
    <div className="flex flex-col gap-3">
      <CourseSearch
        index={term?.index ?? null}
        selectedCodes={selectedCodes}
        disabled={!term || full}
        onAdd={(course) => addCourse(course.code)}
      />
      {full ? (
        <p className="text-xs text-ink-3">{t('courses.limitReached', { max: MAX_SELECTED_COURSES })}</p>
      ) : null}

      {missing.map((s) => (
        <p key={s.code} role="status" className="rounded-md bg-warn-soft px-2.5 py-1.5 text-xs text-warn">
          {t('courses.missingFromTerm', { code: s.code })}
        </p>
      ))}

      {present.length > 0 && term ? (
        <>
          <ul className="flex flex-col gap-1.5" aria-label={t('courses.heading')}>
            {present.map((s, i) => (
              <SelectedCourseCard
                key={s.code}
                course={term.coursesByCode.get(s.code)!}
                colorIndex={s.colorIndex}
                optionCount={optionCounts?.[i] ?? null}
                instructors={term.instructorsById}
                term={term.dataset.term}
                onRemove={() => removeCourse(s.code)}
              />
            ))}
          </ul>
          {credits !== null ? (
            <p className="tabular px-1 text-xs text-ink-3">{t('courses.totalCredits', { credits })}</p>
          ) : null}
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-line-strong px-4 py-5">
          <h3 className="text-md font-semibold text-ink">{t('courses.emptyTitle')}</h3>
          <p className="mt-1 text-sm text-ink-2">{t('courses.emptyBody')}</p>
          {plans.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs font-medium text-ink-2">{t('courses.trySample')}</p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {plans.map((plan) => (
                  <li key={plan.id}>
                    <button
                      type="button"
                      onClick={() => replaceCourses(plan.courseCodes)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm text-ink hover:bg-surface-2"
                    >
                      <span>{plan.label}</span>
                      <span className="tabular text-xs text-ink-3">
                        {tn('courses.courseCount', plan.courseCodes.length)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-2xs text-ink-3">{t('courses.sampleDisclaimer')}</p>
            </div>
          ) : null}
        </div>
      )}
      <div className="px-1 text-2xs text-ink-3">
        <p>{t('app.unofficial')}</p>
        <p className="mt-1 flex items-center gap-1.5">
          <span>
            {t('app.developedBy')}{' '}
            <a
              href={DEVELOPER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm text-ink-2 underline-offset-2 hover:text-ink hover:underline"
            >
              Mohammed Jabbar
              <span className="sr-only"> {t('app.developerProfile')}</span>
            </a>
          </span>
          <a
            href={REPOSITORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('app.sourceCode')}
            title={t('app.sourceCode')}
            className="-my-1 inline-flex size-6 items-center justify-center rounded-sm text-ink-2 hover:text-ink"
          >
            <GitHubMark className="size-3.5" />
          </a>
        </p>
      </div>
    </div>
  );
}
