import { createContext } from 'react';
import type { ImportProgress } from '@/realtime/events';

export interface RealtimeContextValue {
  /** Progress events received so far, by import id, oldest first. */
  imports: ReadonlyMap<string, ImportProgress[]>;
  /** Subscribed and receiving events. False for the demo, when real-time is not configured, and while reconnecting. */
  isConnected: boolean;
}

export const RealtimeContext = createContext<RealtimeContextValue | null>(null);
