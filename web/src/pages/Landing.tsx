import { useState, type JSX } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { Button } from '@/components/ui/button';
import { ThemeSwitch } from '@/theme/ThemeSwitch';

export function Landing(): JSX.Element {
  const { signInAsDemo, signInWithGoogle, user } = useAuth();
  const navigate = useNavigate();
  const [hasError, setHasError] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  async function run(action: () => Promise<void>): Promise<void> {
    setHasError(false);
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setHasError(true);
    } finally {
      setIsBusy(false);
    }
  }

  async function tryDemo(): Promise<void> {
    await signInAsDemo();
    await navigate('/dashboard');
  }

  if (user && !user.isAnonymous) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <main className="relative mx-auto flex min-h-svh max-w-2xl flex-col justify-center gap-6 p-6">
      <div className="absolute top-6 right-6">
        <ThemeSwitch />
      </div>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Fuel Tracker</h1>
      <div className="h-1 w-16 rounded-full bg-brand" />
      <p className="text-lg text-muted-foreground">
        See what you really pay for fuel. Turn your GasBuddy logs into price, MPG and spending
        charts for every vehicle.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" disabled={isBusy} onClick={() => void run(tryDemo)}>
          Try the demo
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={isBusy}
          onClick={() => void run(signInWithGoogle)}
        >
          Sign in
        </Button>
      </div>
      {hasError && (
        <p role="alert" className="text-sm text-destructive">
          Sign-in failed. Please try again.
        </p>
      )}
    </main>
  );
}
