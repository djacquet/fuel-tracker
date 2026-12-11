import { useState, type JSX } from 'react';
import { useAuth } from '@/auth/useAuth';
import { Button } from '@/components/ui/button';

export function DemoBanner(): JSX.Element | null {
  const { signInWithGoogle, user } = useAuth();
  const [hasError, setHasError] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  if (!user?.isAnonymous) {
    return null;
  }

  async function signUp(): Promise<void> {
    setHasError(false);
    setIsBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error(error);
      setHasError(true);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <aside
      aria-label="Demo mode"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand bg-brand/10 px-4 py-3 text-sm"
    >
      <p>
        You're viewing sample data.
        {hasError && (
          <span role="alert" className="ml-2 text-destructive">
            Sign-up failed. Please try again.
          </span>
        )}
      </p>
      <Button size="sm" disabled={isBusy} onClick={() => void signUp()}>
        Sign up to track your own
      </Button>
    </aside>
  );
}
