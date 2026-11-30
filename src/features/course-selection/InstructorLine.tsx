import { ChevronDown, Star } from 'lucide-react';
import { adjustedRating, type Instructor } from '@/engine';
import { useI18n } from '@/i18n';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/cn';
import type { InstructorStance } from '@/lib/settings/settings';
import { useWorkspaceStore } from '@/stores/workspaceStore';

export function RatingText({ instructor }: { instructor: Instructor | undefined }) {
  const { t, tn, formatNumber } = useI18n();
  const rating = instructor?.rating;
  if (!rating) {
    return (
      <span className="text-xs text-ink-3" title={t('instructors.noRatingTitle')}>
        {t('instructors.noRating')}
      </span>
    );
  }
  const one = (v: number) => formatNumber(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <span
      className="tabular inline-flex items-center gap-1 text-xs text-ink-2"
      title={t('instructors.ratingTitle', {
        raw: one(rating.overall),
        count: rating.reviewCount,
        adjusted: one(adjustedRating(rating.overall, rating.reviewCount)),
      })}
    >
      <Star aria-hidden className="size-3 fill-current text-ink-3" />
      <span>{t('instructors.rating', { rating: one(rating.overall) })}</span>
      <span className="text-ink-3">({tn('instructors.reviews', rating.reviewCount)})</span>
    </span>
  );
}

const STANCE_LABEL = {
  prefer: 'instructors.preferred',
  avoid: 'instructors.avoided',
  exclude: 'instructors.excluded',
} as const;

/** Instructor name, rating and a menu to prefer, avoid or exclude them. */
export function InstructorLine({
  instructorId,
  instructor,
}: {
  instructorId: string;
  instructor: Instructor | undefined;
}) {
  const { t } = useI18n();
  const stance = useWorkspaceStore((s) => s.settings.instructors[instructorId]);
  const setStance = useWorkspaceStore((s) => s.setInstructorStance);
  const name = instructor?.name ?? instructorId;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <DropdownMenu>
        <DropdownMenuTrigger
          className="inline-flex max-w-full items-center gap-0.5 truncate rounded-sm text-sm text-ink hover:underline"
          aria-label={t('instructors.stanceMenu', { name })}
        >
          <span className="truncate">{name}</span>
          <ChevronDown aria-hidden className="size-3 shrink-0 text-ink-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>{t('instructors.stanceMenu', { name })}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={stance ?? 'none'}
            onValueChange={(v) => setStance(instructorId, v === 'none' ? null : (v as InstructorStance))}
          >
            <DropdownMenuRadioItem value="none">{t('instructors.clear')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="prefer">{t('instructors.prefer')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="avoid">{t('instructors.avoid')}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="exclude">{t('instructors.exclude')}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <RatingText instructor={instructor} />
      {stance ? (
        <span
          className={cn(
            'rounded-sm px-1 text-2xs font-medium',
            stance === 'prefer'
              ? 'bg-ok-soft text-ok'
              : stance === 'avoid'
                ? 'bg-warn-soft text-warn'
                : 'bg-bad-soft text-bad',
          )}
        >
          {t(STANCE_LABEL[stance])}
        </span>
      ) : null}
    </div>
  );
}
