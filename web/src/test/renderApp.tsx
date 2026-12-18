import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { vi } from 'vitest';
import { AuthContext, type AuthContextValue, type AuthUser } from '@/auth/AuthContext';
import { ThemeContext } from '@/theme/ThemeContext';

export const signedInUser: AuthUser = { displayName: 'Pat', isAnonymous: false, uid: 'user-1' };
export const demoUser: AuthUser = { displayName: null, isAnonymous: true, uid: 'anon-1' };

interface RenderOptions {
  auth?: Partial<AuthContextValue>;
  path: string;
  routes: Record<string, ReactElement>;
}

export function renderApp({ auth = {}, path, routes }: RenderOptions): void {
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
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              {Object.entries(routes).map(([routePath, element]) => (
                <Route key={routePath} path={routePath} element={element} />
              ))}
            </Routes>
          </MemoryRouter>
        </AuthContext>
      </QueryClientProvider>
    </ThemeContext>,
  );
}

export interface FetchCall {
  body: unknown;
  method: string;
  path: string;
}

/** Replaces fetch with canned JSON responses keyed by "METHOD /path", and records each call. */
export function stubApi(responses: Record<string, { status?: number; body: unknown }>): FetchCall[] {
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
