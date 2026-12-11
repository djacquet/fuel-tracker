import { createContext } from 'react';
import type { Theme } from '@/theme/theme';

export interface ThemeContextValue {
  setTheme: (theme: Theme) => void;
  theme: Theme;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);
