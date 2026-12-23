import type { JSX, ReactNode } from 'react';
import { NavLink } from 'react-router';
import { AskButton } from '@/agent/AskButton';
import { useAuth } from '@/auth/useAuth';
import { DemoBanner } from '@/components/DemoBanner';
import { Button } from '@/components/ui/button';
import { ThemeSwitch } from '@/theme/ThemeSwitch';

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  `rounded-md px-2 py-1 text-sm ${isActive ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'}`;

interface AppPageProps {
  actions?: ReactNode;
  children: ReactNode;
  title: string;
  /** Widens the page for tables with many columns. */
  wide?: boolean;
}

export function AppPage({ actions, children, title, wide = false }: AppPageProps): JSX.Element {
  const { signOut, user } = useAuth();
  const canImport = user !== null && !user.isAnonymous;

  return (
    <main className={`mx-auto flex ${wide ? 'max-w-6xl' : 'max-w-5xl'} flex-col gap-6 p-6`}>
      <DemoBanner />
      <nav aria-label="Main" className="-mb-3 flex flex-wrap gap-1">
        <NavLink className={navLinkClass} to="/dashboard">
          Dashboard
        </NavLink>
        <NavLink className={navLinkClass} to="/fillups">
          Fill-ups
        </NavLink>
        <NavLink className={navLinkClass} to="/stations">
          Stations
        </NavLink>
        {canImport && (
          <NavLink className={navLinkClass} to="/import">
            Import
          </NavLink>
        )}
      </nav>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-brand pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="flex items-center gap-3">
          {actions}
          <AskButton />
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
