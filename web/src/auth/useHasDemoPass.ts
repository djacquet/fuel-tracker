import { useSyncExternalStore } from 'react';
import type { AuthUser } from '@/auth/AuthContext';
import { getDemoPass, subscribeToDemoPass } from '@/lib/demoPass';

export function useHasDemoPass(user: AuthUser | null): boolean {
  return useSyncExternalStore(
    subscribeToDemoPass,
    () => user !== null && user.isAnonymous && getDemoPass(user.uid) !== null,
  );
}
