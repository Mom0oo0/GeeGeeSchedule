import { LoaderCircle, RotateCw } from 'lucide-react';
import { useEffect } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useScheduleSolver } from '@/features/schedule-results/useScheduleSolver';
import { I18nProvider, useI18n } from '@/i18n';
import { useCatalogStore } from '@/stores/catalogStore';
import { useLocaleStore } from '@/stores/localeStore';
import { useTermState } from '@/stores/selectors';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { useBootstrap } from './useBootstrap';

function DataGate() {
  const { t } = useI18n();
  const manifest = useCatalogStore((s) => s.manifest);
  const termState = useTermState();
  const termId = useWorkspaceStore((s) => s.termId);
  const loadTerm = useCatalogStore((s) => s.loadTerm);
  const loadManifest = useCatalogStore((s) => s.loadManifest);
  useScheduleSolver();

  const error =
    manifest.status === 'error' ? manifest.message : termState.status === 'error' ? termState.message : null;
  if (error) {
    return (
      <AppShell>
        <div role="alert" className="m-auto flex max-w-md flex-col items-start gap-3 p-6">
          <h2 className="text-md font-semibold text-ink">{t('data.loadFailed')}</h2>
          <p className="text-sm text-ink-2">{error}</p>
          <Button
            variant="secondary"
            onClick={() => {
              useCatalogStore.setState((s) => ({
                manifest: s.manifest.status === 'error' ? { status: 'idle' } : s.manifest,
                terms: termId ? { ...s.terms, [termId]: { status: 'idle' } } : s.terms,
              }));
              void loadManifest();
              if (termId) void loadTerm(termId);
            }}
          >
            <RotateCw aria-hidden />
            {t('data.retry')}
          </Button>
        </div>
      </AppShell>
    );
  }
  if (manifest.status === 'ready' && manifest.data.terms.length === 0) {
    return (
      <AppShell>
        <p className="m-auto text-sm text-ink-2">{t('data.noTerms')}</p>
      </AppShell>
    );
  }
  if (termState.status !== 'ready') {
    return (
      <AppShell>
        <p role="status" className="m-auto flex items-center gap-2 text-sm text-ink-3">
          <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
          {t('data.loading')}
        </p>
      </AppShell>
    );
  }
  return <AppShell />;
}

function Root() {
  useBootstrap();
  return <DataGate />;
}

export function App() {
  const locale = useLocaleStore((s) => s.locale);
  // Keeps the document language in step for screen readers, hyphenation and browser translation.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <I18nProvider locale={locale}>
      <TooltipProvider delayDuration={300}>
        <Root />
      </TooltipProvider>
    </I18nProvider>
  );
}
