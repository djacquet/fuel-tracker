import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { env } from '@/lib/env';

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  appId: env.VITE_FIREBASE_APP_ID,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
});

export const auth = getAuth(app);
