import { createContext } from 'react';

export interface AuthUser {
  displayName: string | null;
  isAnonymous: boolean;
  uid: string;
}

export interface AuthContextValue {
  isLoading: boolean;
  signInAsDemo: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  user: AuthUser | null;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
