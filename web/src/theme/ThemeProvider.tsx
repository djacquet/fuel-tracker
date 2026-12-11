import { useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';
import { readTheme, saveTheme, type Theme } from '@/theme/theme';
import { ThemeContext, type ThemeContextValue } from '@/theme/ThemeContext';

export function ThemeProvider({ children }: { children: ReactNode }): JSX.Element {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

    function apply(): void {
      const isDark = theme === 'dark' || (theme === 'system' && systemDark.matches);
      document.documentElement.classList.toggle('dark', isDark);
    }

    apply();
    systemDark.addEventListener('change', apply);
    return () => systemDark.removeEventListener('change', apply);
  }, [theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      setTheme: (next): void => {
        saveTheme(next);
        setTheme(next);
      },
      theme,
    }),
    [theme],
  );

  return <ThemeContext value={value}>{children}</ThemeContext>;
}
