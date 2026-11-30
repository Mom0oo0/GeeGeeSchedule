import { Plus, Trash2 } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { ALL_DAYS, toMinutes, type DayOfWeek } from '@/engine';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/field';
import { useI18n } from '@/i18n';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { DayToggles, TimeSelect } from './fields';

/**
 * Accessible form-based editor for unavailable times (hard constraint). One entry can cover several
 * days, so "work, Monday to Friday evenings" is added once. A drag-to-block calendar is planned;
 * this form remains its keyboard and screen-reader alternative.
 */
export function BlockedTimesField() {
  const { t, dayName, formatTime } = useI18n();
  const blocked = useWorkspaceStore((s) => s.settings.blockedTimes);
  const add = useWorkspaceStore((s) => s.addBlockedTime);
  const remove = useWorkspaceStore((s) => s.removeBlockedTime);
  const [adding, setAdding] = useState(false);
  const [days, setDays] = useState<readonly DayOfWeek[]>([]);
  const [start, setStart] = useState(toMinutes(12));
  const [end, setEnd] = useState(toMinutes(13));
  const [label, setLabel] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const id = useId();
  const invalidTime = end <= start;
  const noDay = days.length === 0;

  const toggleDay = (day: DayOfWeek) =>
    setDays((current) =>
      current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort((a, b) => a - b),
    );

  const close = () => {
    setAdding(false);
    setSubmitted(false);
    setDays([]);
    setLabel('');
  };

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    if (invalidTime || noDay) return;
    add({ days, start, end, label: label.trim().slice(0, 80) });
    close();
  };

  const dayList = (list: readonly DayOfWeek[], width: 'short' | 'long') =>
    list.map((d) => dayName(d, width)).join(', ');

  return (
    <div className="flex flex-col gap-2">
      {blocked.length === 0 && !adding ? (
        <p className="text-xs text-ink-3">{t('preferences.blockedEmpty')}</p>
      ) : null}
      {blocked.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {[...blocked]
            .sort((a, b) => (a.days[0] ?? 0) - (b.days[0] ?? 0) || a.start - b.start)
            .map((b) => (
              <li
                key={b.id}
                className="hatched flex items-center gap-2 rounded-md border border-line py-1.5 pr-1 pl-2.5"
              >
                <span className="min-w-0 flex-1 text-sm">
                  {b.label ? <span className="block truncate font-medium text-ink">{b.label}</span> : null}
                  <span className={b.label ? 'text-xs text-ink-2' : 'font-medium text-ink'}>
                    {dayList(b.days, 'short')}
                  </span>{' '}
                  <span className={b.label ? 'tabular text-xs text-ink-2' : 'tabular text-ink-2'}>
                    {formatTime(b.start)} – {formatTime(b.end)}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('preferences.blockedRemove', {
                    days: dayList(b.days, 'long'),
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
          className="flex flex-col gap-2.5 rounded-md border border-line bg-surface-2 p-2.5"
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-xs text-ink-2">{t('preferences.blockedDays')}</legend>
            <DayToggles selected={days} onToggle={toggleDay} days={ALL_DAYS} />
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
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
          {invalidTime ? (
            <p role="alert" className="text-xs text-bad">
              {t('preferences.blockedInvalid')}
            </p>
          ) : submitted && noDay ? (
            <p role="alert" className="text-xs text-bad">
              {t('preferences.blockedNoDay')}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={close}>
              {t('preferences.blockedCancel')}
            </Button>
            <Button size="sm" variant="primary" type="submit" disabled={invalidTime}>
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
