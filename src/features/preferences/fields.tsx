import type { DayOfWeek, Minutes } from '@/engine';
import { WEEKDAYS } from '@/engine';
import { NativeSelect } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import type { Strictness } from '@/lib/settings/settings';

const STEP = 30;
const FIRST = 7 * 60;
const LAST = 23 * 60;
const TIME_OPTIONS: readonly Minutes[] = Array.from(
  { length: (LAST - FIRST) / STEP + 1 },
  (_, i) => FIRST + i * STEP,
);

export function TimeSelect({
  value,
  onChange,
  id,
  label,
  disabled,
  options = TIME_OPTIONS,
}: {
  value: Minutes;
  onChange: (value: Minutes) => void;
  id?: string;
  label?: string;
  disabled?: boolean;
  options?: readonly Minutes[];
}) {
  const { formatTime } = useI18n();
  const all = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="tabular"
    >
      {all.map((m) => (
        <option key={m} value={m}>
          {formatTime(m)}
        </option>
      ))}
    </NativeSelect>
  );
}

export function StrictnessControl<T extends Strictness>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly T[];
  label: string;
}) {
  const { t } = useI18n();
  return (
    <Segmented
      size="sm"
      label={label}
      value={value}
      onChange={onChange}
      options={options.map((o) => ({ value: o, label: t(`preferences.strictness.${o}`) }))}
      className="w-auto shrink-0"
    />
  );
}

/**
 * Weekday toggles. Each is a pressed/unpressed button. The short name is what sighted users see; the
 * full day name is the accessible name, given as hidden text rather than an overriding aria-label.
 */
export function DayToggles({
  selected,
  onToggle,
  days = WEEKDAYS,
}: {
  selected: readonly DayOfWeek[];
  onToggle: (day: DayOfWeek) => void;
  days?: readonly DayOfWeek[];
}) {
  const { dayName } = useI18n();
  return (
    <div className="flex gap-1">
      {days.map((day) => {
        const on = selected.includes(day);
        return (
          <button
            key={day}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(day)}
            className={cn(
              'h-8 flex-1 rounded-md border text-sm font-medium transition-colors',
              on
                ? 'border-accent bg-accent-soft text-accent-text'
                : 'border-line-strong bg-surface text-ink-2 hover:bg-surface-2',
            )}
          >
            <span aria-hidden>{dayName(day, 'short')}</span>
            <span className="sr-only">{dayName(day)}</span>
          </button>
        );
      })}
    </div>
  );
}
