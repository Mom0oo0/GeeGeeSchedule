import { Plus, Trash2 } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { ALL_DAYS, toMinutes, type DayOfWeek } from '@/engine';
import { Button } from '@/components/ui/button';
import { NativeSelect, TextInput } from '@/components/ui/field';
import { useI18n } from '@/i18n';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { TimeSelect } from './fields';

/**
 * Accessible form-based editor for unavailable times (hard constraint). A drag-to-block calendar
 * is planned; this form remains its keyboard and screen-reader alternative.
 */
export function BlockedTimesField() {
  const { t, dayName, formatTime } = useI18n();
  const blocked = useWorkspaceStore((s) => s.settings.blockedTimes);
  const add = useWorkspaceStore((s) => s.addBlockedTime);
  const remove = useWorkspaceStore((s) => s.removeBlockedTime);
  const [adding, setAdding] = useState(false);
  const [day, setDay] = useState<DayOfWeek>(0);
  const [start, setStart] = useState(toMinutes(12));
  const [end, setEnd] = useState(toMinutes(14));
  const [label, setLabel] = useState('');
  const id = useId();
  const invalid = end <= start;

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (invalid) return;
    add({ day, start, end, label: label.trim().slice(0, 80) });
    setAdding(false);
    setLabel('');
  };

  return (
    <div className="flex flex-col gap-2">
      {blocked.length === 0 && !adding ? (
        <p className="text-xs text-ink-3">{t('preferences.blockedEmpty')}</p>
      ) : null}
      {blocked.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {[...blocked]
            .sort((a, b) => a.day - b.day || a.start - b.start)
            .map((b) => (
              <li
                key={b.id}
                className="hatched flex items-center gap-2 rounded-md border border-line py-1 pr-1 pl-2.5"
              >
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium text-ink">{dayName(b.day, 'short')}</span>{' '}
                  <span className="tabular text-ink-2">
                    {formatTime(b.start)} – {formatTime(b.end)}
                  </span>
                  {b.label ? <span className="ml-1.5 truncate text-xs text-ink-3">{b.label}</span> : null}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('preferences.blockedRemove', {
                    day: dayName(b.day),
                    start: formatTime(b.start),
                    end: formatTime(b.end),
                  })}
                  onClick={() => remove(b.id)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
        </ul>
      ) : null}

      {adding ? (
        <form
          onSubmit={submit}
          className="flex flex-col gap-2 rounded-md border border-line bg-surface-2 p-2.5"
        >
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-xs text-ink-2">
              {t('preferences.blockedDay')}
              <NativeSelect value={day} onChange={(e) => setDay(Number(e.target.value) as DayOfWeek)}>
                {ALL_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {dayName(d)}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-2">
              {t('preferences.blockedStart')}
              <TimeSelect value={start} onChange={setStart} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-ink-2">
              {t('preferences.blockedEnd')}
              <TimeSelect value={end} onChange={setEnd} />
            </label>
          </div>
          <label htmlFor={`${id}-label`} className="flex flex-col gap-1 text-xs text-ink-2">
            {t('preferences.blockedLabel')}
            <TextInput
              id={`${id}-label`}
              value={label}
              maxLength={80}
              placeholder={t('preferences.blockedLabelPlaceholder')}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          {invalid ? (
            <p role="alert" className="text-xs text-bad">
              {t('preferences.blockedInvalid')}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              {t('timetable.close')}
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={invalid}>
              {t('preferences.blockedSave')}
            </Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setAdding(true)} className="self-start">
          <Plus aria-hidden />
          {t('preferences.blockedAdd')}
        </Button>
      )}
    </div>
  );
}
