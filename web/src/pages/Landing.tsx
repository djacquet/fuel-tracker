import { useEffect, useRef, useState, type JSX } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { useHasDemoPass } from '@/auth/useHasDemoPass';
import { Button } from '@/components/ui/button';
import { startDemoSession, wakeApi } from '@/lib/api';
import { requestTurnstileToken } from '@/lib/turnstile';
import { ThemeSwitch } from '@/theme/ThemeSwitch';

export function Landing(): JSX.Element {
  const { signInAsDemo, signInWithGoogle, user } = useAuth();
  const hasDemoPass = useHasDemoPass(user);
  const navigate = useNavigate();
  const turnstileRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    wakeApi();
  }, []);

  async function run(action: () => Promise<void>, failure: string): Promise<void> {
    setError(null);
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setError(failure);
    } finally {
      setIsBusy(false);
    }
  }

  async function tryDemo(): Promise<void> {
    if (!hasDemoPass) {
      if (!turnstileRef.current) {
        throw new Error('Missing Turnstile container');
      }

      const token = await requestTurnstileToken(turnstileRef.current);
      await signInAsDemo();
      await startDemoSession(token);
    }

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
        <Button
          size="lg"
          disabled={isBusy}
          onClick={() => void run(tryDemo, 'Could not start the demo. Please try again.')}
        >
          Try the demo
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={isBusy}
          onClick={() => void run(signInWithGoogle, 'Sign-in failed. Please try again.')}
        >
          Sign in
        </Button>
      </div>
      <div ref={turnstileRef} className="empty:hidden" />
      {user?.isAnonymous && !hasDemoPass && !isBusy && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Your demo session has ended. Try the demo again to start a new one.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </main>
  );
}
