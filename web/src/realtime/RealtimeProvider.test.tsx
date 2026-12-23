import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthUser } from '@/auth/AuthContext';
import { connectRealtime, type RealtimeOptions } from '@/realtime/appSyncClient';
import { RealtimeProvider } from '@/realtime/RealtimeProvider';
import { useRealtime } from '@/realtime/useRealtime';
import { demoUser, signedInUser } from '@/test/renderApp';

const env = vi.hoisted(() => ({
  VITE_APPSYNC_HTTP_HOST: 'http.test' as string | undefined,
  VITE_APPSYNC_REALTIME_HOST: 'realtime.test' as string | undefined,
}));

const closeConnection = vi.hoisted(() => vi.fn());

vi.mock('@/lib/env', () => ({ env }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'id-token' } } }));
vi.mock('@/realtime/appSyncClient', () => ({ connectRealtime: vi.fn(() => ({ close: closeConnection })) }));

const connect = vi.mocked(connectRealtime);

function Probe(): JSX.Element {
  const { imports, isConnected } = useRealtime();
  return (
    <p>
      {isConnected ? 'connected' : 'not connected'};{' '}
      {[...imports].map(([id, events]) => `${id}: ${events.map((e) => e.stage).join(',')}`).join(' ')}
    </p>
  );
}

function renderProvider(user: AuthUser | null, queryClient = new QueryClient()): (next: AuthUser | null) => void {
  const tree = (current: AuthUser | null): JSX.Element => (
    <QueryClientProvider client={queryClient}>
      <AuthContext
        value={{ isLoading: false, signInAsDemo: vi.fn(), signInWithGoogle: vi.fn(), signOut: vi.fn(), user: current }}
      >
        <RealtimeProvider>
          <Probe />
        </RealtimeProvider>
      </AuthContext>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(user));
  return (next) => rerender(tree(next));
}

function options(): RealtimeOptions {
  const call = connect.mock.lastCall;
  if (!call) {
    throw new Error('connectRealtime was not called');
  }

  return call[0];
}

beforeEach(() => {
  env.VITE_APPSYNC_HTTP_HOST = 'http.test';
  env.VITE_APPSYNC_REALTIME_HOST = 'realtime.test';
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('RealtimeProvider', () => {
  it("connects a signed-in user to their own channel with their Firebase token", async () => {
    renderProvider(signedInUser);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(options()).toMatchObject({
      channel: '/fuel/users/user-1/*',
      httpHost: 'http.test',
      realtimeHost: 'realtime.test',
    });
    expect(await options().getToken()).toBe('id-token');
    expect(screen.getByText(/^not connected/)).toBeInTheDocument();

    act(() => options().onStatus('connected'));
    expect(screen.getByText(/^connected/)).toBeInTheDocument();
    act(() => options().onStatus('connecting'));
    expect(screen.getByText(/^not connected/)).toBeInTheDocument();
  });

  it('never connects the demo, a signed-out visitor, or without both hosts', () => {
    renderProvider(demoUser);
    renderProvider(null);
    env.VITE_APPSYNC_REALTIME_HOST = undefined;
    renderProvider(signedInUser);

    expect(connect).not.toHaveBeenCalled();
  });

  it('closes the connection on sign-out', () => {
    const update = renderProvider(signedInUser);
    act(() => options().onStatus('connected'));

    update(demoUser);

    expect(closeConnection).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^not connected/)).toBeInTheDocument();
  });

  it('refreshes fill-ups, stations and vehicles when a fill-up changes', () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    renderProvider(signedInUser, queryClient);

    act(() =>
      options().onEvent({ type: 'fillup.changed', action: 'updated', vehicleIds: [3], fillupId: 9, at: 'now' }),
    );

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ['fillups'],
      ['stations'],
      ['vehicles'],
    ]);
  });

  it('ignores events that do not match a known shape', () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    renderProvider(signedInUser, queryClient);

    act(() => {
      options().onEvent({ type: 'fillup.changed', action: 'exploded', vehicleIds: [], at: 'now' });
      options().onEvent({ type: 'agent.token' });
      options().onEvent('text');
    });

    expect(invalidate).not.toHaveBeenCalled();
    expect(screen.getByText('not connected;')).toBeInTheDocument();
  });

  it('collects import progress by import id, in arrival order', () => {
    renderProvider(signedInUser);

    act(() => {
      options().onEvent({ type: 'import.progress', importId: 'a', stage: 'received', rows: 2, at: 'now' });
      options().onEvent({ type: 'import.progress', importId: 'b', stage: 'received', rows: 1, at: 'now' });
      options().onEvent({ type: 'import.progress', importId: 'a', stage: 'validated', valid: 2, at: 'now' });
    });

    expect(screen.getByText('not connected; a: received,validated b: received')).toBeInTheDocument();
  });
});
