import { z } from 'zod';

/** Unset and blank (an unset GitHub variable) both mean off. */
const optionalHost = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const envSchema = z.object({
  VITE_API_BASE_URL: z.url(),
  VITE_APPSYNC_HTTP_HOST: optionalHost,
  VITE_APPSYNC_REALTIME_HOST: optionalHost,
  VITE_FIREBASE_API_KEY: z.string().min(1),
  VITE_FIREBASE_APP_ID: z.string().min(1),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().min(1),
  VITE_FIREBASE_PROJECT_ID: z.string().min(1),
  VITE_TURNSTILE_SITE_KEY: z.string().min(1),
});

export const env = envSchema.parse(import.meta.env);
