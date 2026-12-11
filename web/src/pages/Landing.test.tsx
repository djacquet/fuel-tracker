import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '@/auth/AuthContext';
import { RequireAuth } from '@/auth/RequireAuth';
import { Landing } from '@/pages/Landing';
import { ThemeContext } from '@/theme/ThemeContext';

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

  it('sends signed-in users to the dashboard', () => {
    renderApp({ user: { displayName: 'Test', isAnonymous: false, uid: 'uid-1' } });

    expect(screen.getByText('Dashboard page')).toBeInTheDocument();
  });
});

describe('RequireAuth', () => {
  it('sends signed-out visitors to the landing page', () => {
    renderApp({}, '/dashboard');

    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeInTheDocument();
  });
});
