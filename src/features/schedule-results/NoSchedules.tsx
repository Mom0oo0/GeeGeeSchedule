import { CircleSlash } from 'lucide-react';
import type { Diagnostics, SectionRejectionReason } from '@/engine';
import { formatCourseCode } from '@/data/catalog/search';
import { useI18n } from '@/i18n';

/**
 * Explains infeasibility with causes the solver established with certainty. It does not claim a
 * minimal conflict set; relaxation-based suggestions are planned.
 */
export function NoSchedules({ diagnostics }: { diagnostics: Diagnostics }) {
  const { t, tn } = useI18n();
  const items: string[] = [];

  for (const lock of diagnostics.lockConflicts) {
    const section = lock.sectionId;
    if (lock.reason === 'sameComponent') items.push(t('noSchedules.lock.sameComponent', { section }));
    else if (lock.reason === 'differentGroups')
      items.push(
        t('noSchedules.lock.differentGroups', { section, course: formatCourseCode(lock.courseCode) }),
      );
    else
      items.push(t('noSchedules.lock.reason', { section, reason: t(`noSchedules.reasons.${lock.reason}`) }));
  }
  for (const code of diagnostics.optionLimitExceeded)
    items.push(t('noSchedules.tooMany', { code: formatCourseCode(code) }));

  const courseBlocks = diagnostics.courses
    .filter((c) => c.remainingOptions === 0 && !diagnostics.optionLimitExceeded.includes(c.courseCode))
    .map((c) => {
      const reasons = (Object.entries(c.rejectedSections) as [SectionRejectionReason, number][])
        .sort((a, b) => b[1] - a[1])
        .map(([reason, count]) =>
          tn('noSchedules.rejected', count, { reason: t(`noSchedules.reasons.${reason}`) }),
        );
      if (c.internalConflictOptions > 0) reasons.push(t('noSchedules.internalConflicts'));
      if (c.lockMismatchOptions > 0) reasons.push(t('noSchedules.lockMismatch'));
      for (const comp of c.emptiedComponents) {
        const [group, kind] = comp.split(' ');
        reasons.push(
          t('noSchedules.emptiedComponent', {
            group: group ?? '',
            kind: kind ? t(`sections.kind.${kind as 'LEC'}`).toLowerCase() : '',
          }),
        );
      }
      return { code: formatCourseCode(c.courseCode), reasons };
    });

  for (const [a, b] of diagnostics.incompatiblePairs) {
    items.push(t('noSchedules.pair', { a: formatCourseCode(a), b: formatCourseCode(b) }));
  }
  if (diagnostics.waitlistedOnlyCourses.length > 0) {
    items.push(
      t('noSchedules.waitlisted', {
        courses: diagnostics.waitlistedOnlyCourses.map(formatCourseCode).join(', '),
      }),
    );
  }
  const nothingSpecific = items.length === 0 && courseBlocks.length === 0;
  // Courses that still have options but lost sections: the context behind pair conflicts.
  const removed = diagnostics.courses
    .filter((c) => c.remainingOptions > 0 && Object.keys(c.rejectedSections).length > 0)
    .map((c) => ({
      code: formatCourseCode(c.courseCode),
      details: (Object.entries(c.rejectedSections) as [SectionRejectionReason, number][])
        .map(([reason, count]) =>
          tn('noSchedules.rejected', count, { reason: t(`noSchedules.reasons.${reason}`) }),
        )
        .join('; '),
    }));

  return (
    <div
      role="status"
      className="mx-auto flex max-w-xl flex-col gap-3 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex items-start gap-2.5">
        <CircleSlash aria-hidden className="mt-0.5 size-5 shrink-0 text-bad" />
        <div>
          <h2 className="text-md font-semibold text-ink">{t('noSchedules.title')}</h2>
          <p className="text-sm text-ink-2">{t('noSchedules.body')}</p>
        </div>
      </div>
      <ul className="flex flex-col gap-2 pl-7.5 text-sm text-ink">
        {courseBlocks.map((block) => (
          <li key={block.code}>
            <p className="font-medium">{t('noSchedules.courseEmpty', { code: block.code })}</p>
            <ul className="mt-0.5 list-disc pl-4 text-ink-2 marker:text-ink-3">
              {block.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </li>
        ))}
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
        {nothingSpecific ? <li className="text-ink-2">{t('noSchedules.combined')}</li> : null}
      </ul>
      {removed.length > 0 ? (
        <div className="border-t border-line pt-3 pl-7.5">
          <h3 className="text-xs font-medium text-ink-2">{t('noSchedules.removedHeading')}</h3>
          <ul className="mt-1 flex flex-col gap-0.5 text-xs text-ink-3">
            {removed.map((r) => (
              <li key={r.code}>{t('noSchedules.removedLine', r)}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
