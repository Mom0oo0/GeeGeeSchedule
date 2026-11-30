import { RotateCcw } from 'lucide-react';
import { useId } from 'react';
import { MAX_WEIGHT, METRIC_IDS } from '@/engine';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { InstructorLine } from '@/features/course-selection/InstructorLine';
import { useI18n } from '@/i18n';
import { MAX_SELECTED_COURSES } from '@/stores/persistence';
import { useLoadedTerm } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';

const WAITLIST_LIMITS = [5, 10, 20, 50, 100];

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <label htmlFor={id} className="text-sm text-ink">
          {label}
        </label>
        {hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** Progressive disclosure: everything a new student does not need on day one. */
export function AdvancedPreferences() {
  const { t } = useI18n();
  const settings = useWorkspaceStore((s) => s.settings);
  const patch = useWorkspaceStore((s) => s.patchSettings);
  const setWeight = useWorkspaceStore((s) => s.setWeight);
  const reset = useWorkspaceStore((s) => s.resetSettings);
  const term = useLoadedTerm();
  const id = useId();
  const stances = Object.keys(settings.instructors).sort();

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <SwitchRow
          label={t('preferences.allowUnknown')}
          checked={settings.allowUnknownAvailability}
          onChange={(v) => patch({ allowUnknownAvailability: v })}
        />
        <SwitchRow
          label={t('preferences.allowTba')}
          hint={t('preferences.allowTbaHint')}
          checked={settings.allowTba}
          onChange={(v) => patch({ allowTba: v })}
        />
        <div className="grid grid-cols-2 gap-2">
          <label htmlFor={`${id}-wl`} className="flex flex-col gap-1 text-xs text-ink-2">
            {t('preferences.maxWaitlist')}
            <NativeSelect
              id={`${id}-wl`}
              value={settings.maxWaitlistSize ?? ''}
              onChange={(e) =>
                patch({ maxWaitlistSize: e.target.value === '' ? null : Number(e.target.value) })
              }
            >
              <option value="">{t('preferences.noLimit')}</option>
              {WAITLIST_LIMITS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label htmlFor={`${id}-wlc`} className="flex flex-col gap-1 text-xs text-ink-2">
            {t('preferences.maxWaitlistedCourses')}
            <NativeSelect
              id={`${id}-wlc`}
              value={settings.maxWaitlistedCourses ?? ''}
              onChange={(e) =>
                patch({ maxWaitlistedCourses: e.target.value === '' ? null : Number(e.target.value) })
              }
            >
              <option value="">{t('preferences.noLimit')}</option>
              {Array.from({ length: MAX_SELECTED_COURSES + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>
      </section>

      <section aria-labelledby={`${id}-weights`} className="flex flex-col gap-2">
        <h3 id={`${id}-weights`} className="text-sm font-medium text-ink">
          {t('preferences.weightsHeading')}
        </h3>
        <p className="text-xs text-ink-3">{t('preferences.weightsHint')}</p>
        <ul className="flex flex-col gap-1.5">
          {METRIC_IDS.map((metric) => {
            const value = settings.weights[metric];
            return (
              <li key={metric} className="grid grid-cols-[1fr_7rem_1.25rem] items-center gap-2">
                <label htmlFor={`${id}-${metric}`} className="truncate text-sm text-ink-2">
                  {t(`preferences.weights.${metric}`)}
                </label>
                <input
                  id={`${id}-${metric}`}
                  type="range"
                  min={0}
                  max={MAX_WEIGHT}
                  step={1}
                  value={value}
                  aria-valuetext={t('preferences.weightValue', { value })}
                  onChange={(e) => setWeight(metric, Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                />
                <span className="tabular text-right text-xs text-ink-3">{value}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-ink">{t('preferences.instructorHeading')}</h3>
        {stances.length === 0 ? (
          <p className="text-xs text-ink-3">{t('preferences.instructorEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {stances.map((instructorId) => (
              <li key={instructorId}>
                <InstructorLine
                  instructorId={instructorId}
                  instructor={term?.instructorsById[instructorId]}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Button variant="ghost" size="sm" onClick={reset} className="self-start">
        <RotateCcw aria-hidden />
        {t('preferences.reset')}
      </Button>
    </div>
  );
}
