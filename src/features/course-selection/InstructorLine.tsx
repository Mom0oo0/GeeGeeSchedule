import { Star } from 'lucide-react';
import type { Instructor } from '@/engine';
import { useI18n } from '@/i18n';

/**
 * Instructor name with their rating. Ratings are information for the student's own judgement: they
 * never change the ranking. To act on one, prefer or remove the section.
 */
export function InstructorLine({
  instructorId,
  instructor,
}: {
  instructorId: string;
  instructor: Instructor | undefined;
}) {
  const { t, tn, formatNumber } = useI18n();
  const rating = instructor?.rating;
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="truncate text-sm text-ink">{instructor?.name ?? instructorId}</span>
      {rating ? (
        <span className="tabular inline-flex items-baseline gap-1 text-xs text-ink-2">
          <Star aria-hidden className="size-3 translate-y-px self-center fill-current text-ink-3" />
          <span>
            {t('instructors.rating', {
              rating: formatNumber(rating.overall, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
            })}
          </span>
          <span className="text-ink-3">({tn('instructors.reviews', rating.reviewCount)})</span>
        </span>
      ) : (
        <span className="text-xs text-ink-3">{t('instructors.noRating')}</span>
      )}
    </div>
  );
}
