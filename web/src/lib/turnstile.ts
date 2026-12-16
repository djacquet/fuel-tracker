import { env } from '@/lib/env';

const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileOptions {
  appearance: 'interaction-only';
  callback: (token: string) => void;
  'error-callback': (code: string) => boolean;
  retry: 'never';
  sitekey: string;
  theme: 'dark' | 'light';
  'timeout-callback': () => void;
  'unsupported-callback': () => void;
}

interface Turnstile {
  remove: (widgetId: string) => void;
  render: (container: HTMLElement, options: TurnstileOptions) => string | null | undefined;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

/**
 * Runs Cloudflare's check and returns its token, which works once and lasts 5 minutes.
 * The widget appears in the container only when the visitor has to do something.
 */
export async function requestTurnstileToken(container: HTMLElement): Promise<string> {
  const turnstile = await loadTurnstile();
  let widgetId: string | null | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      widgetId = turnstile.render(container, {
        appearance: 'interaction-only',
        callback: resolve,
        'error-callback': (code) => {
          reject(new Error(`Turnstile failed with code ${code}`));
          return true;
        },
        retry: 'never',
        sitekey: env.VITE_TURNSTILE_SITE_KEY,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        'timeout-callback': () => reject(new Error('Turnstile timed out')),
        'unsupported-callback': () => reject(new Error('Turnstile does not support this browser')),
      });
      if (!widgetId) {
        reject(new Error('Turnstile could not render'));
      }
    });
  } finally {
    if (widgetId) {
      turnstile.remove(widgetId);
    }
  }
}

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }

  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = (): void => {
      loading = null;
      script.remove();
      reject(new Error('Could not load Turnstile'));
    };
    script.src = scriptUrl;
    script.async = true;
    script.onerror = fail;
    script.onload = (): void => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        fail();
      }
    };
    document.head.append(script);
  });

  return loading;
}
