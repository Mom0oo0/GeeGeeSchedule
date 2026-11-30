import { ChevronRight } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useId, useState, type ReactNode } from 'react';
import type { AvailabilityMode, DeliveryMode } from '@/engine';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';
import { matchingPreset, PRESET_IDS, type PresetId } from '@/lib/settings/presets';
import type { Strictness } from '@/lib/settings/settings';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { AdvancedPreferences } from './AdvancedPreferences';
import { BlockedTimesField } from './BlockedTimesField';
import { DayToggles, StrictnessControl, TimeSelect } from './fields';

function Group({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 border-t border-line pt-4 first:border-t-0 first:pt-0"
    >
      <h3 id={id} className="text-sm font-semibold text-ink">
        {title}
      </h3>
      {hint ? <p className="-mt-1 text-xs text-ink-3">{hint}</p> : null}
      {children}
    </section>
  );
}

const STRICT_ALL: readonly Strictness[] = ['off', 'prefer', 'require'];
const STRICT_ON = ['prefer', 'require'] as const;
const SEAT_MODES: readonly AvailabilityMode[] = ['open-only', 'allow-waitlist', 'planning'];

export function PreferencesPanel() {
  const { t, formatTime } = useI18n();
  const settings = useWorkspaceStore((s) => s.settings);
  const patch = useWorkspaceStore((s) => s.patchSettings);
  const applyPreset = useWorkspaceStore((s) => s.applyPreset);
  const toggleDayOff = useWorkspaceStore((s) => s.toggleDayOff);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const preset = matchingPreset(settings.weights);
  const id = useId();
  const { startTime, endTime, daysOff, lunch, delivery } = settings;

  return (
    <div className="flex flex-col gap-4">
      <Group title={t('preferences.presetLabel')}>
        <ToggleGroup.Root
          type="single"
          value={preset ?? ''}
          onValueChange={(v) => {
            if (v) applyPreset(v as PresetId);
          }}
          aria-label={t('preferences.presetLabel')}
          className="grid grid-cols-2 gap-1"
        >
          {PRESET_IDS.map((p) => (
            <ToggleGroup.Item
              key={p}
              value={p}
              className="h-8 rounded-md border border-line-strong bg-surface px-2 text-left text-sm text-ink-2 transition-colors hover:bg-surface-2 data-[state=on]:border-accent data-[state=on]:bg-accent-soft data-[state=on]:font-medium data-[state=on]:text-accent-text"
            >
              {t(`preferences.presets.${p}`)}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        {preset === null ? <p className="text-xs text-ink-3">{t('preferences.presets.custom')}</p> : null}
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
            <DayToggles selected={daysOff.days} onToggle={toggleDayOff} />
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

          <div className="flex items-start justify-between gap-3">
            <div>
              <label htmlFor={`${id}-lunch`} className="text-sm text-ink-2">
                {t('preferences.lunch')}
              </label>
              <p className="text-xs text-ink-3">
                {t('preferences.lunchHint', {
                  minutes: lunch.minutes,
                  start: formatTime(lunch.windowStart),
                  end: formatTime(lunch.windowEnd),
                })}
              </p>
            </div>
            <Switch
              id={`${id}-lunch`}
              checked={lunch.enabled}
              onCheckedChange={(enabled) => patch({ lunch: { ...lunch, enabled } })}
            />
          </div>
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

      <Group title={t('preferences.language')}>
        <Segmented
          label={t('preferences.language')}
          value={settings.language}
          onChange={(language) => patch({ language })}
          options={[
            { value: 'any', label: t('preferences.languageAny') },
            { value: 'en', label: t('preferences.languageEn') },
            { value: 'fr', label: t('preferences.languageFr') },
          ]}
        />
      </Group>

      <Group title={t('preferences.delivery')}>
        <Segmented<'any' | DeliveryMode>
          label={t('preferences.delivery')}
          value={delivery.mode}
          onChange={(mode) => patch({ delivery: { ...delivery, mode } })}
          options={[
            { value: 'any', label: t('preferences.deliveryAny') },
            { value: 'in-person', label: t('preferences.deliveryInPerson') },
            { value: 'online', label: t('preferences.deliveryOnline') },
            { value: 'hybrid', label: t('preferences.deliveryHybrid') },
          ]}
        />
        {delivery.mode !== 'any' ? (
          <StrictnessControl
            label={t('preferences.delivery')}
            value={delivery.strictness}
            options={STRICT_ON}
            onChange={(strictness) => patch({ delivery: { ...delivery, strictness } })}
          />
        ) : null}
      </Group>

      <Group title={t('preferences.blockedHeading')} hint={t('preferences.blockedHint')}>
        <BlockedTimesField />
      </Group>

      <section className="border-t border-line pt-3">
        <button
          type="button"
          aria-expanded={advancedOpen}
          aria-controls={`${id}-advanced`}
          onClick={() => setAdvancedOpen((o) => !o)}
          className="flex w-full items-center gap-1.5 rounded-sm py-1 text-sm font-semibold text-ink"
        >
          <ChevronRight
            aria-hidden
            className={cn('size-4 text-ink-3 transition-transform duration-150', advancedOpen && 'rotate-90')}
          />
          {t('preferences.advanced')}
        </button>
        {advancedOpen ? (
          <div id={`${id}-advanced`} className="pt-3">
            <AdvancedPreferences />
          </div>
        ) : null}
      </section>
    </div>
  );
}
