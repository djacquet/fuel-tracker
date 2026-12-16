import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTurnstileToken } from '@/lib/turnstile';

vi.mock('@/lib/env', () => ({ env: { VITE_TURNSTILE_SITE_KEY: 'site-key' } }));

type Options = Parameters<NonNullable<Window['turnstile']>['render']>[1];

function stubTurnstile(answer: (options: Options) => void): { remove: ReturnType<typeof vi.fn> } {
  const remove = vi.fn();
  window.turnstile = {
    remove,
    render: (_container, options) => {
      queueMicrotask(() => answer(options));
      return 'widget-1';
    },
  };
  return { remove };
}

afterEach(() => {
  delete window.turnstile;
  document.head.innerHTML = '';
});

describe('requestTurnstileToken', () => {
  it('returns the token and removes the widget', async () => {
    const { remove } = stubTurnstile((options) => options.callback(`token for ${options.sitekey}`));

    await expect(requestTurnstileToken(document.createElement('div'))).resolves.toBe('token for site-key');
    expect(remove).toHaveBeenCalledExactlyOnceWith('widget-1');
  });

  it.each<[string, (options: Options) => void]>([
    ['Turnstile failed with code 300010', (options) => void options['error-callback']('300010')],
    ['Turnstile timed out', (options) => options['timeout-callback']()],
    ['Turnstile does not support this browser', (options) => options['unsupported-callback']()],
  ])('rejects with "%s" and removes the widget', async (message, answer) => {
    const { remove } = stubTurnstile(answer);

    await expect(requestTurnstileToken(document.createElement('div'))).rejects.toThrow(message);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('loads the script again after a failed load', async () => {
    const first = requestTurnstileToken(document.createElement('div'));
    document.head.querySelector('script')?.dispatchEvent(new Event('error'));
    await expect(first).rejects.toThrow('Could not load Turnstile');
    expect(document.head.querySelector('script')).toBeNull();

    const second = requestTurnstileToken(document.createElement('div'));
    const script = document.head.querySelector('script');
    expect(script?.src).toContain('https://challenges.cloudflare.com/turnstile/');
    stubTurnstile((options) => options.callback('token'));
    script?.dispatchEvent(new Event('load'));
    await expect(second).resolves.toBe('token');
  });
});
