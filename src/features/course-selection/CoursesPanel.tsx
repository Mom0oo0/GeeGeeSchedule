import { useMemo } from 'react';
import { SAMPLE_PLANS } from '@/data/mocks/samplePlans';
import { useI18n } from '@/i18n';
import { MAX_SELECTED_COURSES } from '@/stores/persistence';
import { useLatestResult, useSelectedCourses, useTermState } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { CourseSearch } from './CourseSearch';
import { SelectedCourseCard } from './SelectedCourseCard';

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
      <p className="px-1 text-2xs text-ink-3">{t('app.unofficial')}</p>
    </div>
  );
}
