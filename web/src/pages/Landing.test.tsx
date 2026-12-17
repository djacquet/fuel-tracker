import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '@/auth/AuthContext';
import { RequireAuth } from '@/auth/RequireAuth';
import { clearDemoPass, getDemoPass, saveDemoPass } from '@/lib/demoPass';
import { requestTurnstileToken } from '@/lib/turnstile';
import { Landing } from '@/pages/Landing';
import { demoUser, stubApi } from '@/test/renderApp';
import { ThemeContext } from '@/theme/ThemeContext';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'id-token', isAnonymous: true, uid: 'anon-1' } },
}));
vi.mock('@/lib/turnstile', () => ({ requestTurnstileToken: vi.fn() }));

const demoSession = { pass: 'pass-1', expiresAt: '2099-01-01T00:00:00+00:00' };
const healthCall = { body: undefined, method: 'GET', path: '/health' };

beforeEach(() => {
  stubApi({});
});

afterEach(() => {
  clearDemoPass('pass-1');
  vi.mocked(requestTurnstileToken).mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderApp(auth: Partial<AuthContextValue> = {}, path = '/'): void {
  const value: AuthContextValue = {
    isLoading: false,
    signInAsDemo: vi.fn(),
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
    user: null,
    ...auth,
  };

  render(
    <ThemeContext value={{ setTheme: vi.fn(), theme: 'system' }}>
      <AuthContext value={value}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route element={<RequireAuth />}>
              <Route path="/dashboard" element={<p>Dashboard page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext>
    </ThemeContext>,
  );
}

describe('Landing', () => {
  it('offers the demo and sign-in', () => {
    renderApp();

    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('shows an error when sign-in fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp({ signInWithGoogle: vi.fn().mockRejectedValue(new Error('nope')) });

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in failed');
  });

  it('wakes the API when the page opens', () => {
    const calls = stubApi({ 'GET /health': { body: { status: 'ok' } } });
    renderApp();

    expect(calls).toEqual([healthCall]);
  });

  it('sends signed-in users to the dashboard', () => {
    renderApp({ user: { displayName: 'Test', isAnonymous: false, uid: 'uid-1' } });

    expect(screen.getByText('Dashboard page')).toBeInTheDocument();
  });
});

describe('Try the demo', () => {
  it('checks the visitor, signs in, gets a pass and opens the dashboard', async () => {
    vi.mocked(requestTurnstileToken).mockResolvedValue('token');
    const calls = stubApi({ 'POST /demo-session': { body: demoSession } });
    const signInAsDemo = vi.fn().mockResolvedValue(undefined);
    renderApp({ signInAsDemo, user: demoUser });

    await userEvent.click(screen.getByRole('button', { name: 'Try the demo' }));

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(signInAsDemo).toHaveBeenCalledOnce();
    expect(calls).toEqual([
      healthCall,
      { body: { turnstileToken: 'token' }, method: 'POST', path: '/demo-session' },
    ]);
    expect(getDemoPass('anon-1')).toBe('pass-1');
  });

  it('does not create a user when the check fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(requestTurnstileToken).mockRejectedValue(new Error('nope'));
    const signInAsDemo = vi.fn();
    renderApp({ signInAsDemo });

    await userEvent.click(screen.getByRole('button', { name: 'Try the demo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start the demo.');
    expect(signInAsDemo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeEnabled();
  });

  it('stays on the landing page when the API refuses a pass', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(requestTurnstileToken).mockResolvedValue('token');
    stubApi({ 'POST /demo-session': { status: 503, body: { title: 'Unavailable' } } });
    renderApp({ signInAsDemo: vi.fn().mockResolvedValue(undefined), user: demoUser });

    await userEvent.click(screen.getByRole('button', { name: 'Try the demo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start the demo.');
    expect(screen.queryByText('Dashboard page')).not.toBeInTheDocument();
  });

  it('skips the check while the pass is still good', async () => {
    saveDemoPass({ ...demoSession, uid: 'anon-1' });
    renderApp({ user: demoUser });

    await userEvent.click(screen.getByRole('button', { name: 'Try the demo' }));

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(requestTurnstileToken).not.toHaveBeenCalled();
  });
});

describe('RequireAuth', () => {
  it('lets demo visitors in with a pass and sends them back when it is rejected', async () => {
    saveDemoPass({ ...demoSession, uid: 'anon-1' });
    renderApp({ user: demoUser }, '/dashboard');
    expect(screen.getByText('Dashboard page')).toBeInTheDocument();

    act(() => clearDemoPass('pass-1'));

    expect(await screen.findByRole('status')).toHaveTextContent('Your demo session has ended.');
  });

  it('sends signed-out visitors to the landing page', () => {
    renderApp({}, '/dashboard');

    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeInTheDocument();
  });
});
