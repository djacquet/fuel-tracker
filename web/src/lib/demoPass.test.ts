import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearDemoPass, getDemoPass, saveDemoPass, subscribeToDemoPass } from '@/lib/demoPass';

const inAnHour = (): string => new Date(Date.now() + 3_600_000).toISOString();

afterEach(() => {
  clearDemoPass('pass-1');
  clearDemoPass('pass-2');
  localStorage.clear();
  vi.resetModules();
});

describe('demoPass', () => {
  it('returns the pass only to the uid it was issued to', () => {
    saveDemoPass({ expiresAt: inAnHour(), pass: 'pass-1', uid: 'anon-1' });

    expect(getDemoPass('anon-1')).toBe('pass-1');
    expect(getDemoPass('anon-2')).toBeNull();
  });

  it('ignores an expired pass', () => {
    saveDemoPass({ expiresAt: '2024-01-01T00:00:00+00:00', pass: 'pass-1', uid: 'anon-1' });

    expect(getDemoPass('anon-1')).toBeNull();
  });

  it('forgets a rejected pass and tells subscribers, but keeps a newer one', () => {
    const listener = vi.fn();
    saveDemoPass({ expiresAt: inAnHour(), pass: 'pass-2', uid: 'anon-1' });
    const unsubscribe = subscribeToDemoPass(listener);

    clearDemoPass('pass-1');
    expect(getDemoPass('anon-1')).toBe('pass-2');
    expect(listener).not.toHaveBeenCalled();

    clearDemoPass('pass-2');
    expect(getDemoPass('anon-1')).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it('survives a reload and ignores damaged storage', async () => {
    saveDemoPass({ expiresAt: inAnHour(), pass: 'pass-1', uid: 'anon-1' });
    vi.resetModules();
    expect((await import('@/lib/demoPass')).getDemoPass('anon-1')).toBe('pass-1');

    localStorage.setItem('demoPass', '{"pass":');
    vi.resetModules();
    expect((await import('@/lib/demoPass')).getDemoPass('anon-1')).toBeNull();
  });
});
