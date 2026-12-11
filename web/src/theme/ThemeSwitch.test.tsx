import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ThemeSwitch } from '@/theme/ThemeSwitch';

const systemDark = Object.assign(new EventTarget(), { matches: false });

function setSystemDark(matches: boolean): void {
  systemDark.matches = matches;
  act(() => {
    systemDark.dispatchEvent(new Event('change'));
  });
}

function renderSwitch(): void {
  render(
    <ThemeProvider>
      <ThemeSwitch />
    </ThemeProvider>,
  );
}

describe('ThemeSwitch', () => {
  beforeEach(() => {
    localStorage.clear();
    systemDark.matches = false;
    vi.stubGlobal('matchMedia', () => systemDark);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the system setting until the user chooses', () => {
    systemDark.matches = true;
    renderSwitch();

    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
    expect(document.documentElement).toHaveClass('dark');

    setSystemDark(false);

    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('switches to dark and saves the choice', async () => {
    renderSwitch();

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));

    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('keeps a saved choice when the system setting differs', () => {
    localStorage.setItem('theme', 'light');
    systemDark.matches = true;
    renderSwitch();

    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('falls back to the system setting when the saved choice is invalid', () => {
    localStorage.setItem('theme', 'purple');
    renderSwitch();

    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  });

  it('still switches when storage is blocked', async () => {
    const blocked = (): never => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    renderSwitch();

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));

    expect(document.documentElement).toHaveClass('dark');
  });
});
