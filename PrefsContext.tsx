import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { translate } from '../lib/i18n';
import type { Lang, TKey } from '../lib/i18n';

type Theme = 'dark' | 'light' | 'system';

interface PrefsValue {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  theme: Theme;
  resolvedTheme: 'dark' | 'light';
  lite: boolean;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  setLite: (v: boolean) => void;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
}

const PrefsContext = createContext<PrefsValue>({
  lang: 'en',
  dir: 'ltr',
  theme: 'dark',
  resolvedTheme: 'dark',
  lite: false,
  setLang: () => {},
  setTheme: () => {},
  setLite: () => {},
  t: (k) => String(k),
});

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => read<Lang>('zerak.lang', 'en'));
  const [theme, setThemeState] = useState<Theme>(() => read<Theme>('zerak.theme', 'dark'));
  const [lite, setLiteState] = useState<boolean>(() => read<boolean>('zerak.lite', false));
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : true
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: 'dark' | 'light' = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.classList.toggle('light', resolvedTheme === 'light');
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.classList.toggle('lite', lite);
    root.style.colorScheme = resolvedTheme;
  }, [lang, resolvedTheme, lite]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem('zerak.lang', JSON.stringify(l));
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    localStorage.setItem('zerak.theme', JSON.stringify(t));
  }, []);
  const setLite = useCallback((v: boolean) => {
    setLiteState(v);
    localStorage.setItem('zerak.lite', JSON.stringify(v));
  }, []);

  const t = useCallback((key: TKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);

  const value = useMemo(
    () => ({ lang, dir: (lang === 'ar' ? 'rtl' : 'ltr') as 'ltr' | 'rtl', theme, resolvedTheme, lite, setLang, setTheme, setLite, t }),
    [lang, theme, resolvedTheme, lite, setLang, setTheme, setLite, t]
  );

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export const usePrefs = () => useContext(PrefsContext);
