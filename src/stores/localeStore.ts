import { create } from 'zustand';
import type { Locale } from '@/i18n';
import { loadLocale, saveLocale } from './persistence';

/** First visit: follow the browser's language. uOttawa is bilingual, so French is a first-class choice. */
function initialLocale(): Locale {
  const saved = loadLocale();
  if (saved) return saved;
  const browser = typeof navigator === 'undefined' ? '' : navigator.language;
  return browser.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

interface LocaleState {
  readonly locale: Locale;
  setLocale: (locale: Locale) => void;
}

/** The interface language. Course data (titles, section details) stays as the source publishes it. */
export const useLocaleStore = create<LocaleState>()((set) => ({
  locale: initialLocale(),
  setLocale: (locale) => {
    saveLocale(locale);
    set({ locale });
  },
}));
