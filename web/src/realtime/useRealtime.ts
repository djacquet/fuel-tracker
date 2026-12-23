import { useContext } from 'react';
import { RealtimeContext, type RealtimeContextValue } from '@/realtime/RealtimeContext';

const off: RealtimeContextValue = { imports: new Map(), isConnected: false };

/** Real-time state; outside a RealtimeProvider it reads as off. */
export function useRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext) ?? off;
}
