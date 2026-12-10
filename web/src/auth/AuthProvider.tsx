import { useQueryClient } from '@tanstack/react-query';
import { FirebaseError } from 'firebase/app';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue, type AuthUser } from '@/auth/AuthContext';
import { auth } from '@/lib/firebase';

const cancelledPopupCodes = ['auth/cancelled-popup-request', 'auth/popup-closed-by-user'];

function toAuthUser(user: User): AuthUser {
  return { displayName: user.displayName, isAnonymous: user.isAnonymous, uid: user.uid };
}

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const queryClient = useQueryClient();
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(auth, (firebaseUser) => {
        setUser(firebaseUser && toAuthUser(firebaseUser));
        setIsLoading(false);
      }),
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoading,
      signInAsDemo: async (): Promise<void> => {
        const credential = await signInAnonymously(auth);
        setUser(toAuthUser(credential.user));
      },
      signInWithGoogle: async (): Promise<void> => {
        try {
          await signInWithPopup(auth, new GoogleAuthProvider());
        } catch (error) {
          if (!(error instanceof FirebaseError && cancelledPopupCodes.includes(error.code))) {
            throw error;
          }
        }
      },
      signOut: async (): Promise<void> => {
        await firebaseSignOut(auth);
        queryClient.clear();
      },
      user,
    }),
    [isLoading, queryClient, user],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
