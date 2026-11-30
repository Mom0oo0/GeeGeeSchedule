import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { DayOfWeek, Minutes } from '@/engine';
import { en } from './messages/en';
import { fr } from './messages/fr';

/**
 * Minimal typed i18n. A catalog is a nested object of strings and plural forms; keys are checked at
 * compile time, and a French catalog typed as `Messages` must provide every key.
 */
type PluralForms = { readonly one: string; readonly other: string };
type Catalog = { readonly [key: string]: string | PluralForms | Catalog };

type Widen<T> = T extends string
  ? string
  : T extends PluralForms
    ? PluralForms
    : { readonly [K in keyof T]: Widen<T[K]> };
export type Messages = Widen<typeof en>;

type Join<P extends string, K extends string> = P extends '' ? K : `${P}.${K}`;
type KeysOf<T, Leaf, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends Leaf
    ? Join<P, K>
    : T[K] extends PluralForms | string
      ? never
      : KeysOf<T[K], Leaf, Join<P, K>>;
}[keyof T & string];

export type MessageKey = KeysOf<typeof en, string>;
export type PluralKey = KeysOf<typeof en, PluralForms>;
export type Params = Readonly<Record<string, string | number>>;

export type Locale = 'en' | 'fr';
const CATALOGS: Readonly<Record<Locale, Catalog>> = { en, fr };
const INTL_LOCALE: Readonly<Record<Locale, string>> = { en: 'en-CA', fr: 'fr-CA' };

function lookup(catalog: Catalog, key: string): string | PluralForms | undefined {
  let node: string | PluralForms | Catalog | undefined = catalog;
  for (const part of key.split('.')) {
    if (node === undefined || typeof node === 'string') return undefined;
    node = (node as Catalog)[part];
  }
  return node as string | PluralForms | undefined;
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export interface I18n {
  readonly locale: Locale;
  t: (key: MessageKey, params?: Params) => string;
  /** Plural-aware: picks `one` or `other` with Intl.PluralRules; `{count}` is always available. */
  tn: (key: PluralKey, count: number, params?: Params) => string;
  formatTime: (minutes: Minutes) => string;
  dayName: (day: DayOfWeek, width?: 'long' | 'short' | 'narrow') => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDateTime: (iso: string) => string;
  /** Day and month only, for compact labels. */
  formatDate: (iso: string) => string;
}

// 2024-01-01 is a Monday, so day 0 maps to Monday.
const MONDAY_UTC = Date.UTC(2024, 0, 1);

export function createI18n(locale: Locale): I18n {
  const catalog = CATALOGS[locale];
  const intl = INTL_LOCALE[locale];
  const plural = new Intl.PluralRules(intl);
  const timeFormat = new Intl.DateTimeFormat(intl, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const dateTimeFormat = new Intl.DateTimeFormat(intl, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Toronto',
  });
  const dateFormat = new Intl.DateTimeFormat(intl, {
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Toronto',
  });
  const dayFormats = {
    long: new Intl.DateTimeFormat(intl, { weekday: 'long', timeZone: 'UTC' }),
    short: new Intl.DateTimeFormat(intl, { weekday: 'short', timeZone: 'UTC' }),
    narrow: new Intl.DateTimeFormat(intl, { weekday: 'narrow', timeZone: 'UTC' }),
  };

  const t = (key: MessageKey, params?: Params): string => {
    const value = lookup(catalog, key);
    return typeof value === 'string' ? interpolate(value, params) : key;
  };

  return {
    locale,
    t,
    tn: (key, count, params) => {
      const value = lookup(catalog, key);
      if (value === undefined || typeof value === 'string') return key;
      const form = plural.select(count) === 'one' ? value.one : value.other;
      return interpolate(form, { count: new Intl.NumberFormat(intl).format(count), ...params });
    },
    // Course times are wall-clock minutes; formatting them as UTC avoids any time-zone shift.
    formatTime: (minutes) => timeFormat.format(new Date(Date.UTC(2024, 0, 1, 0, minutes))),
    dayName: (day, width = 'long') => dayFormats[width].format(new Date(MONDAY_UTC + day * 86_400_000)),
    formatNumber: (value, options) => new Intl.NumberFormat(intl, options).format(value),
    formatDate: (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
    },
    formatDateTime: (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? iso : dateTimeFormat.format(date);
    },
  };
}

const I18nContext = createContext<I18n>(createI18n('en'));

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => createI18n(locale), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
