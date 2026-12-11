import type { JSX, ReactNode } from 'react';
import { useAuth } from '@/auth/useAuth';
import { DemoBanner } from '@/components/DemoBanner';
import { Button } from '@/components/ui/button';
import { ThemeSwitch } from '@/theme/ThemeSwitch';

interface AppPageProps {
  actions?: ReactNode;
  children: ReactNode;
  title: string;
}

export function AppPage({ actions, children, title }: AppPageProps): JSX.Element {
  const { signOut } = useAuth();

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <DemoBanner />
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-brand pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="flex items-center gap-3">
          {actions}
          <ThemeSwitch />
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </header>
      {children}
    </main>
  );
}
