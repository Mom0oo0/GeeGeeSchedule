import { Ban, CircleCheck, CircleHelp, Hourglass } from 'lucide-react';
import type { Availability } from '@/engine';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { availabilityLabel, type AvailabilityTone } from './availabilityLabel';

const TONE_CLASS: Record<AvailabilityTone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  bad: 'text-bad',
  neutral: 'text-ink-3',
};

const TONE_ICON: Record<AvailabilityTone, typeof CircleCheck> = {
  ok: CircleCheck,
  warn: Hourglass,
  bad: Ban,
  neutral: CircleHelp,
};

/** Icon plus text, so status never relies on colour alone. */
export function AvailabilityBadge({
  availability,
  className,
}: {
  availability: Availability;
  className?: string;
}) {
  const i18n = useI18n();
  const label = availabilityLabel(availability, i18n);
  const Icon = TONE_ICON[label.tone];
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-xs font-medium', TONE_CLASS[label.tone], className)}
    >
      <Icon aria-hidden className="size-3.5" />
      {label.text}
    </span>
  );
}
