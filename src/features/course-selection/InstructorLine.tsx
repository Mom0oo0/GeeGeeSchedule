import { Star } from 'lucide-react';
import type { Instructor } from '@/engine';
import { useI18n } from '@/i18n';

/**
 * Instructor name with their rating, linked to where it comes from. Ratings are information for the
 * student's own judgement: they never change the ranking. To act on one, prefer or remove the
 * section. An instructor without a rating is shown by name alone.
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
  const summary = rating ? (
    <>
      <Star aria-hidden className="size-3 translate-y-px self-center fill-current text-ink-3" />
      <span>
        {t('instructors.rating', {
          rating: formatNumber(rating.overall, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
        })}
      </span>
      {/* The gap is visual only; the space keeps the words apart when read aloud. */}{' '}
      <span className="text-ink-3">({tn('instructors.reviews', rating.reviewCount)})</span>
    </>
  ) : null;
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="truncate text-sm text-ink">{instructor?.name ?? instructorId}</span>
      {rating && rating.sourceUrl ? (
        <a
          href={rating.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="tabular inline-flex items-baseline gap-1 rounded-sm text-xs text-ink-2 underline-offset-2 hover:text-ink hover:underline"
        >
          {summary}
          <span className="sr-only"> {t('instructors.ratingSource')}</span>
        </a>
      ) : rating ? (
        <span className="tabular inline-flex items-baseline gap-1 text-xs text-ink-2">{summary}</span>
      ) : null}
    </div>
  );
}
