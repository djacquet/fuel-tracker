import { z } from 'zod';

const storageKey = 'theme';

const themeSchema = z.enum(['dark', 'light', 'system']);

export type Theme = z.infer<typeof themeSchema>;

export function readTheme(): Theme {
  try {
    return themeSchema.catch('system').parse(localStorage.getItem(storageKey));
  } catch {
    return 'system';
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    // Storage can be blocked; the choice then lasts until the page reloads.
  }
}
