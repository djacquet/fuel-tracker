import { createContext } from 'react';
import type { ChartSpec } from '@/agent/askAgent';

export interface ChatTurn {
  answer: string;
  charts: ChartSpec[];
  error: string | null;
  id: number;
  question: string;
  state: 'done' | 'error' | 'stopped' | 'streaming';
  /** What the agent is doing, such as "Looking up your vehicles"; null while it writes. */
  status: string | null;
}

export interface AgentChatValue {
  ask: (question: string) => void;
  /** Starts a new conversation. */
  clear: () => void;
  isBusy: boolean;
  /** Questions left in the caller's daily quota, known after the first answer. */
  remaining: number | null;
  stop: () => void;
  turns: ChatTurn[];
}

/** Null where no AgentChatProvider is mounted, such as in page tests; the Ask button then hides. */
export const AgentChatContext = createContext<AgentChatValue | null>(null);
