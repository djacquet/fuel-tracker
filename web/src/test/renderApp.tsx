import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import { AuthContext, type AuthContextValue, type AuthUser } from '@/auth/AuthContext';
import { RealtimeContext, type RealtimeContextValue } from '@/realtime/RealtimeContext';
import { ThemeContext } from '@/theme/ThemeContext';

export const signedInUser: AuthUser = { displayName: 'Pat', isAnonymous: false, uid: 'user-1' };
export const demoUser: AuthUser = { displayName: null, isAnonymous: true, uid: 'anon-1' };

interface RenderOptions {
  auth?: Partial<AuthContextValue>;
  path: string;
  /** Leave out for real-time off. */
  realtime?: RealtimeContextValue;
  routes: Record<string, ReactElement>;
}

export function renderApp({ auth = {}, path, realtime, routes }: RenderOptions): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const value: AuthContextValue = {
    isLoading: false,
    signInAsDemo: vi.fn(),
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
    user: signedInUser,
    ...auth,
  };

  render(
    <ThemeContext value={{ setTheme: vi.fn(), theme: 'system' }}>
      <QueryClientProvider client={queryClient}>
        <AuthContext value={value}>
          <RealtimeContext value={realtime ?? null}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                {Object.entries(routes).map(([routePath, element]) => (
                  <Route key={routePath} path={routePath} element={element} />
                ))}
              </Routes>
            </MemoryRouter>
          </RealtimeContext>
        </AuthContext>
      </QueryClientProvider>
    </ThemeContext>,
  );

  return queryClient;
}

export interface FetchCall {
  body: unknown;
  method: string;
  path: string;
}

interface StubResponse {
  body?: unknown;
  status?: number;
  /** A text/event-stream body sent chunk by chunk; the stream pauses at a promise until it settles. */
  stream?: (string | Promise<void>)[];
  wait?: Promise<void>;
}

/** One server-sent event, as the agent endpoint writes it. */
export function sse(type: string, data: object): string {
  return `event: ${type}\ndata: ${JSON.stringify({ ...data, type })}\n\n`;
}

function eventStream(items: (string | Promise<void>)[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const item of items) {
          if (typeof item === 'string') {
            controller.enqueue(encoder.encode(item));
          } else {
            await item;
          }
        }

        controller.close();
      } catch {
        // The reader cancelled the stream.
      }
    },
  });
}

/**
 * Replaces fetch with canned JSON responses keyed by "METHOD /path", and records each call.
 * A response with `wait` is held back until that promise settles.
 */
export function stubApi(responses: Record<string, StubResponse>): FetchCall[] {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL, init?: RequestInit): Promise<Response> => {
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ body, method, path: input.pathname });
      const response = responses[`${method} ${input.pathname}`];
      if (!response) {
        return new Response(null, { status: 404 });
      }

      await response.wait;
      if (response.stream) {
        return new Response(eventStream(response.stream), { headers: { 'Content-Type': 'text/event-stream' } });
      }

      if (response.status === 204) {
        return new Response(null, { status: 204 });
      }

      return new Response(JSON.stringify(response.body), {
        headers: { 'Content-Type': 'application/json' },
        status: response.status ?? 200,
      });
    }),
  );

  return calls;
}
