import { useQuery } from '@tanstack/react-query';
import type { JSX } from 'react';
import { useAuth } from '@/auth/useAuth';
import { Button } from '@/components/ui/button';
import { fetchMe } from '@/lib/api';
import { ThemeSwitch } from '@/theme/ThemeSwitch';

export function Dashboard(): JSX.Element {
  const { signOut, user } = useAuth();
  const me = useQuery({ queryKey: ['me', user?.uid], queryFn: fetchMe });

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4 border-b-2 border-brand pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <div className="flex items-center gap-3">
          <ThemeSwitch />
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </header>
      {me.isPending && (
        <div role="status" aria-label="Loading" className="h-20 animate-pulse rounded-lg bg-muted" />
      )}
      {me.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not reach the API.
        </p>
      )}
      {me.isSuccess && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg border p-4 text-sm">
          <dt className="text-muted-foreground">Mode</dt>
          <dd>{me.data.isAnonymous ? 'Demo' : 'Signed in'}</dd>
          <dt className="text-muted-foreground">User ID</dt>
          <dd className="font-mono break-all">{me.data.uid}</dd>
        </dl>
      )}
    </main>
  );
}
