import { z } from 'zod';

const storageKey = 'demoPass';

const demoPassSchema = z.object({
  expiresAt: z.iso.datetime({ offset: true }),
  pass: z.string().min(1),
  uid: z.string().min(1),
});

export type StoredDemoPass = z.infer<typeof demoPassSchema>;

const listeners = new Set<() => void>();
let current = read();

window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) {
    current = read();
    notify();
  }
});

/** The demo pass for this uid, or null when there is none or it has expired. */
export function getDemoPass(uid: string): string | null {
  return current?.uid === uid && Date.parse(current.expiresAt) > Date.now() ? current.pass : null;
}

export function saveDemoPass(demoPass: StoredDemoPass): void {
  current = demoPass;
  try {
    localStorage.setItem(storageKey, JSON.stringify(demoPass));
  } catch {
    // Storage can be blocked; the pass then lasts until the page reloads.
  }

  notify();
}

/** Forgets a pass the API rejected, unless a newer one has replaced it. */
export function clearDemoPass(rejected: string): void {
  if (current?.pass !== rejected) {
    return;
  }

  current = null;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Storage can be blocked; there is then nothing to remove.
  }

  notify();
}

export function subscribeToDemoPass(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function read(): StoredDemoPass | null {
  try {
    return demoPassSchema.nullable().catch(null).parse(JSON.parse(localStorage.getItem(storageKey) ?? 'null'));
  } catch {
    return null;
  }
}
