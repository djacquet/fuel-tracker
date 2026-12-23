import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';
import { useAuth } from '@/auth/useAuth';
import { env } from '@/lib/env';
import { auth } from '@/lib/firebase';
import { fillupsKey, stationsKey, vehiclesKey } from '@/lib/queries';
import { connectRealtime } from '@/realtime/appSyncClient';
import { realtimeEventSchema, type ImportProgress } from '@/realtime/events';
import { RealtimeContext, type RealtimeContextValue } from '@/realtime/RealtimeContext';

async function idToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Not signed in');
  }

  return user.getIdToken();
}

/**
 * Listens on the signed-in user's channel. The demo never changes, so anonymous users never connect,
 * and nothing connects unless both AppSync hosts are configured.
 */
export function RealtimeProvider({ children }: { children: ReactNode }): JSX.Element {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [connectedChannel, setConnectedChannel] = useState<string | null>(null);
  const [imports, setImports] = useState<ReadonlyMap<string, ImportProgress[]>>(new Map());
  const httpHost = env.VITE_APPSYNC_HTTP_HOST;
  const realtimeHost = env.VITE_APPSYNC_REALTIME_HOST;
  const channel = user && !user.isAnonymous && httpHost && realtimeHost ? `/fuel/users/${user.uid}/*` : null;

  useEffect(() => {
    if (!channel || !httpHost || !realtimeHost) {
      return undefined;
    }

    const connection = connectRealtime({
      channel,
      getToken: idToken,
      httpHost,
      onEvent: (payload) => {
        const event = realtimeEventSchema.safeParse(payload);
        if (!event.success) {
          return;
        }

        if (event.data.type === 'fillup.changed') {
          void queryClient.invalidateQueries({ queryKey: [fillupsKey] });
          void queryClient.invalidateQueries({ queryKey: [stationsKey] });
          void queryClient.invalidateQueries({ queryKey: [vehiclesKey] });
        } else {
          const progress = event.data;
          setImports((current) =>
            new Map(current).set(progress.importId, [...(current.get(progress.importId) ?? []), progress]),
          );
        }
      },
      onStatus: (status) => setConnectedChannel(status === 'connected' ? channel : null),
      realtimeHost,
    });
    return () => connection.close();
  }, [channel, httpHost, queryClient, realtimeHost]);

  const value = useMemo<RealtimeContextValue>(
    () => ({ imports, isConnected: channel !== null && connectedChannel === channel }),
    [channel, connectedChannel, imports],
  );

  return <RealtimeContext value={value}>{children}</RealtimeContext>;
}
