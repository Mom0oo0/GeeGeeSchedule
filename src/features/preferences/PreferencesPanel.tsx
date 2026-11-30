import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { AvailabilityMode, DayOfWeek, RankingGoals } from '@/engine';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { TOP_K } from '@/features/schedule-results/buildProblem';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import type { Strictness } from '@/lib/settings/settings';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { BlockedTimesField } from './BlockedTimesField';
import { DayToggles, StrictnessControl, TimeSelect } from './fields';

function Group({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2.5 border-t border-line pt-4 first:border-t-0 first:pt-0"
    >
      <div>
        <h3 id={id} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        {hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

const STRICT_ALL: readonly Strictness[] = ['off', 'prefer', 'require'];
const STRICT_ON = ['prefer', 'require'] as const;
const SEAT_MODES: readonly AvailabilityMode[] = ['open-only', 'include-full'];
// Monday to Saturday: some course components meet on Saturdays.
const DAYS_OFF_CHOICES: readonly DayOfWeek[] = [0, 1, 2, 3, 4, 5];
// In the order they are applied when both are on (docs/ranking-model.md §4).
const GOALS: readonly (keyof RankingGoals)[] = ['fewerDays', 'compactDays'];

export function PreferencesPanel() {
  const { t } = useI18n();
  const settings = useWorkspaceStore((s) => s.settings);
  const patch = useWorkspaceStore((s) => s.patchSettings);
  const toggleGoal = useWorkspaceStore((s) => s.toggleGoal);
  const toggleDayOff = useWorkspaceStore((s) => s.toggleDayOff);
  const reset = useWorkspaceStore((s) => s.resetSettings);
  const id = useId();
  const { goals, startTime, endTime, daysOff } = settings;

  return (
    <div className="flex flex-col gap-4">
      <Group title={t('preferences.goalsLabel')} hint={t('preferences.goalsHint', { count: TOP_K })}>
        <div className="flex flex-col gap-1.5">
          {GOALS.map((goal) => {
            const on = goals[goal];
            return (
              <button
                key={goal}
                type="button"
                aria-pressed={on}
                onClick={() => toggleGoal(goal)}
                className={cn(
                  'flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors',
                  on ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:bg-surface-2',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-4 shrink-0 place-items-center rounded-[4px] border',
                    on ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
                  )}
                >
                  {on ? <Check className="size-3" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0">
                  <span className={cn('block text-sm font-medium', on ? 'text-accent-text' : 'text-ink')}>
                    {t(`preferences.goals.${goal}`)}
                  </span>
                  <span className="block text-xs text-ink-3">{t(`preferences.goalHints.${goal}`)}</span>
                </span>
              </button>
            );
          })}
        </div>
        {goals.fewerDays && goals.compactDays ? (
          <p className="text-xs text-ink-3">{t('preferences.goalsBoth')}</p>
        ) : null}
      </Group>

      <Group title={t('preferences.weekHeading')} hint={t('preferences.strictnessHint')}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-ink-2">{t('preferences.daysOffHint')}</span>
              <StrictnessControl
                label={t('preferences.daysOff')}
                value={daysOff.strictness}
                options={STRICT_ON}
                onChange={(strictness) => patch({ daysOff: { ...daysOff, strictness } })}
              />
            </div>
            <DayToggles selected={daysOff.days} onToggle={toggleDayOff} days={DAYS_OFF_CHOICES} />
          </div>

          {(
            [
              ['startTime', t('preferences.startTime'), startTime],
              ['endTime', t('preferences.endTime'), endTime],
            ] as const
          ).map(([key, label, target]) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-${key}`} className="text-sm text-ink-2">
                {label}
              </label>
              <div className="flex items-center gap-2">
                <TimeSelect
                  id={`${id}-${key}`}
                  value={target.minutes}
                  disabled={target.strictness === 'off'}
                  onChange={(minutes) => patch({ [key]: { ...target, minutes } })}
                />
                <StrictnessControl
                  label={label}
                  value={target.strictness}
                  options={STRICT_ALL}
                  onChange={(strictness) => patch({ [key]: { ...target, strictness } })}
                />
              </div>
            </div>
          ))}
        </div>
      </Group>

      <Group title={t('preferences.seats')}>
        <Segmented
          label={t('preferences.seats')}
          value={settings.availabilityMode}
          onChange={(availabilityMode) => patch({ availabilityMode })}
          options={SEAT_MODES.map((m) => ({ value: m, label: t(`preferences.seatModes.${m}`) }))}
        />
        <p className="text-xs text-ink-3">{t(`preferences.seatModeHints.${settings.availabilityMode}`)}</p>
      </Group>

      <Group title={t('preferences.blockedHeading')} hint={t('preferences.blockedHint')}>
        <BlockedTimesField />
      </Group>

      <div className="border-t border-line pt-3">
        <Button size="sm" variant="ghost" onClick={reset}>
          {t('preferences.reset')}
        </Button>
      </div>
    </div>
  );
}
