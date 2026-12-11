import { Monitor, Moon, Sun } from 'lucide-react';
import type { JSX } from 'react';
import { useTheme } from '@/theme/useTheme';

const options = [
  { icon: Sun, label: 'Light', value: 'light' },
  { icon: Moon, label: 'Dark', value: 'dark' },
  { icon: Monitor, label: 'System', value: 'system' },
] as const;

export function ThemeSwitch(): JSX.Element {
  const { setTheme, theme } = useTheme();

  return (
    <fieldset className="inline-flex rounded-lg border p-0.5">
      <legend className="sr-only">Color theme</legend>
      {options.map(({ icon: Icon, label, value }) => (
        <label
          key={value}
          title={label}
          className="relative flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground not-has-checked:hover:text-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <input
            type="radio"
            name="theme"
            className="sr-only"
            checked={theme === value}
            onChange={() => setTheme(value)}
          />
          <Icon aria-hidden className="size-4" />
          <span className="sr-only">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
