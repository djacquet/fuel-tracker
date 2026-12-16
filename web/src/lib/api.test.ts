import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchVehicles, startDemoSession } from '@/lib/api';
import { clearDemoPass, getDemoPass, saveDemoPass } from '@/lib/demoPass';
import { auth } from '@/lib/firebase';
import { stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const inAnHour = new Date(Date.now() + 3_600_000).toISOString();

function signIn(isAnonymous: boolean): void {
  Object.assign(auth, { currentUser: { getIdToken: async () => 'id-token', isAnonymous, uid: 'anon-1' } });
}

function sentHeaders(): Headers {
  return new Headers(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.headers);
}

beforeEach(() => {
  saveDemoPass({ expiresAt: inAnHour, pass: 'pass-1', uid: 'anon-1' });
});

afterEach(() => {
  clearDemoPass('pass-1');
  clearDemoPass('pass-2');
  Object.assign(auth, { currentUser: null });
  vi.unstubAllGlobals();
});

describe('demo pass', () => {
  it('is sent by demo visitors', async () => {
    signIn(true);
    stubApi({ 'GET /vehicles': { body: [] } });

    await fetchVehicles();

    expect(sentHeaders().get('X-Demo-Pass')).toBe('pass-1');
    expect(sentHeaders().get('Authorization')).toBe('Bearer id-token');
  });

  it('is not sent by signed-in users', async () => {
    signIn(false);
    stubApi({ 'GET /vehicles': { body: [] } });

    await fetchVehicles();

    expect(sentHeaders().has('X-Demo-Pass')).toBe(false);
  });

  it('is forgotten after a 403 but not after other errors', async () => {
    signIn(true);
    stubApi({ 'GET /vehicles': { status: 500, body: {} } });
    await expect(fetchVehicles()).rejects.toThrow('500');
    expect(getDemoPass('anon-1')).toBe('pass-1');

    stubApi({ 'GET /vehicles': { status: 403, body: {} } });
    await expect(fetchVehicles()).rejects.toThrow('403');
    expect(getDemoPass('anon-1')).toBeNull();
  });

  it('is stored when a demo session starts', async () => {
    signIn(true);
    const calls = stubApi({ 'POST /demo-session': { body: { pass: 'pass-2', expiresAt: '2099-01-01T00:00:00+00:00' } } });

    await startDemoSession('token');

    expect(calls[0]?.body).toEqual({ turnstileToken: 'token' });
    expect(getDemoPass('anon-1')).toBe('pass-2');
  });
});
