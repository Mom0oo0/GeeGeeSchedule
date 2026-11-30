import type { Meeting, Term } from '@/engine';
import { useI18n } from '@/i18n';

function formatIsoDate(iso: string, locale: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1)),
  );
}

/** Meeting times as text: day, time range, week pattern, date range and room. */
export function MeetingList({ meetings, term }: { meetings: readonly Meeting[]; term: Term | null }) {
  const { t, dayName, formatTime, locale } = useI18n();
  const intlLocale = locale === 'fr' ? 'fr-CA' : 'en-CA';
  return (
    <ul className="flex flex-col gap-0.5">
      {meetings.map((m, i) => {
        if (m.type === 'tba')
          return (
            <li key={i} className="text-xs text-warn">
              {t('sections.tba')}
            </li>
          );
        if (m.type === 'async')
          return (
            <li key={i} className="text-xs text-ink-2">
              {t('sections.async')}
            </li>
          );
        const extras: string[] = [];
        if (m.weekPattern === 'odd') extras.push(t('sections.oddWeeks'));
        if (m.weekPattern === 'even') extras.push(t('sections.evenWeeks'));
        if (m.startDate || m.endDate) {
          extras.push(
            t('sections.dateRange', {
              start: formatIsoDate(m.startDate ?? term?.startDate ?? '', intlLocale),
              end: formatIsoDate(m.endDate ?? term?.endDate ?? '', intlLocale),
            }),
          );
        }
        return (
          <li key={i} className="flex flex-wrap gap-x-2 text-xs text-ink-2">
            <span className="tabular">
              <span className="inline-block w-8 font-medium text-ink">{dayName(m.day, 'short')}</span>
              {formatTime(m.start)} – {formatTime(m.end)}
            </span>
            {m.location ? (
              <span className="text-ink-3">
                {t('sections.location', { building: m.location.building, room: m.location.room })}
              </span>
            ) : null}
            {extras.length > 0 ? <span className="text-ink-3">{extras.join(', ')}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
