import { useCallback, useSyncExternalStore } from 'react';

const THEME_KEY = 'geegee:theme';
type Theme = 'light' | 'dark';

const listeners = new Set<() => void>();

function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

/**
 * The initial theme is applied by an inline script in index.html before first paint; this hook
 * reads it from the <html> class and persists explicit choices.
 */
export function useTheme(): { theme: Theme; toggle: () => void } {
  const theme = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    currentTheme,
    () => 'light' as const,
  );
  const toggle = useCallback(() => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Storage unavailable: the choice lasts for this page only.
    }
    for (const l of listeners) l();
  }, []);
  return { theme, toggle };
}
