import type { JSX } from 'react';
import { Navigate, Outlet } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { useHasDemoPass } from '@/auth/useHasDemoPass';

export function RequireAuth(): JSX.Element {
  const { isLoading, user } = useAuth();
  const hasDemoPass = useHasDemoPass(user);

  if (isLoading) {
    return (
      <div role="status" aria-label="Loading" className="mx-auto max-w-5xl p-6">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  return user && (!user.isAnonymous || hasDemoPass) ? <Outlet /> : <Navigate to="/" replace />;
}
