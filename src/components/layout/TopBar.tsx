import { CalendarClock, FlaskConical, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/field';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTheme } from '@/hooks/useTheme';
import { useI18n } from '@/i18n';
import { useCatalogStore } from '@/stores/catalogStore';
import { useLocaleStore } from '@/stores/localeStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { LogoMark } from './Logo';

function DataNotice() {
  const { t, formatDateTime, formatDate } = useI18n();
  const manifest = useCatalogStore((s) => s.manifest);
  if (manifest.status !== 'ready') return null;
  if (!manifest.data.synthetic) {
    // Real data is a snapshot: its date is always on screen, and the exact time is one click away.
    return (
      <Popover>
        <PopoverTrigger className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap text-ink-3 hover:bg-surface-2 hover:text-ink">
          <CalendarClock aria-hidden className="size-3.5" />
          {/* On a phone the bar has room for the icon only; the date is in the popover. */}
          <span className="sr-only sm:not-sr-only">
            {t('topBar.dataBadge', { date: formatDate(manifest.data.generatedAt) })}
          </span>
        </PopoverTrigger>
        <PopoverContent align="end">
          <p className="text-sm text-ink-2">
            {t('topBar.dataUpdated', { date: formatDateTime(manifest.data.generatedAt) })}
          </p>
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <Popover>
      <PopoverTrigger className="inline-flex h-7 items-center gap-1.5 rounded-md border border-warn/40 bg-warn-soft px-2 text-xs font-medium whitespace-nowrap text-warn hover:brightness-95">
        <FlaskConical aria-hidden className="size-3.5" />
        <span className="hidden sm:inline">{t('topBar.syntheticBadge')}</span>
        <span className="sm:hidden">{t('topBar.syntheticBadgeShort')}</span>
      </PopoverTrigger>
      <PopoverContent align="end">
        <h2 className="text-sm font-semibold text-ink">{t('topBar.syntheticTitle')}</h2>
        <p className="mt-1 text-sm text-ink-2">{t('topBar.syntheticBody')}</p>
        <p className="mt-2 text-xs text-ink-3">
          {t('topBar.snapshot', { date: formatDateTime(manifest.data.generatedAt) })}
        </p>
      </PopoverContent>
    </Popover>
  );
}

export function TopBar() {
  const { t, locale } = useI18n();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const { theme, toggle } = useTheme();
  const manifest = useCatalogStore((s) => s.manifest);
  const termId = useWorkspaceStore((s) => s.termId);
  const setTerm = useWorkspaceStore((s) => s.setTerm);
  const terms = manifest.status === 'ready' ? manifest.data.terms : [];

  return (
    <header className="flex h-13 min-w-0 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:gap-3 sm:px-4">
      <div className="flex items-center gap-2">
        <LogoMark className="size-6" />
        <h1 className="text-md font-semibold tracking-tight whitespace-nowrap text-ink">
          GeeGee<span className="hidden font-normal text-ink-2 sm:inline"> Schedule</span>
        </h1>
      </div>
      <div className="mx-1 hidden h-5 w-px bg-line sm:block" />
      <label className="flex items-center gap-2">
        <span className="sr-only sm:not-sr-only sm:text-sm sm:text-ink-3">{t('topBar.term')}</span>
        <NativeSelect
          value={termId ?? ''}
          disabled={terms.length === 0}
          onChange={(e) => setTerm(e.target.value)}
          className="h-7 max-w-[9.5rem] border-transparent bg-surface-2 text-sm font-medium hover:border-line-strong sm:max-w-none"
        >
          {terms.map((term) => (
            <option key={term.id} value={term.id}>
              {term.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <DataNotice />
        {/* Labelled in the language it switches to, as on bilingual Canadian sites. */}
        <Button
          variant="ghost"
          size="icon"
          lang={locale === 'en' ? 'fr' : 'en'}
          onClick={() => setLocale(locale === 'en' ? 'fr' : 'en')}
          className="text-xs font-semibold tracking-wide"
        >
          <span aria-hidden>{t('topBar.otherLanguage')}</span>
          <span className="sr-only">{t('topBar.otherLanguageLabel')}</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={theme === 'dark' ? t('topBar.themeLight') : t('topBar.themeDark')}
          onClick={toggle}
        >
          {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
        </Button>
      </div>
    </header>
  );
}
