import { z } from 'zod';
import { env } from '@/lib/env';
import { auth } from '@/lib/firebase';

const meSchema = z.object({
  isAnonymous: z.boolean(),
  uid: z.string(),
});

export type Me = z.infer<typeof meSchema>;

export async function fetchMe(): Promise<Me> {
  return meSchema.parse(await getJson('/me'));
}

async function getJson(path: string): Promise<unknown> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(new URL(path, env.VITE_API_BASE_URL), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`GET ${path} failed with status ${response.status}`);
  }

  return response.json();
}
