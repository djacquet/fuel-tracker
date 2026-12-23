import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react';
import { AgentChatContext, type AgentChatValue, type ChatTurn } from '@/agent/AgentChatContext';
import { askAgent, historyTurns, maxAnswerLength, type AgentEvent } from '@/agent/askAgent';
import { useAuth } from '@/auth/useAuth';
import { ApiError } from '@/lib/api';

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Could not reach the assistant. Check your connection and try again.';
}

function applyEvent(turn: ChatTurn, event: AgentEvent): ChatTurn {
  switch (event.type) {
    case 'status':
      return { ...turn, status: event.label };
    case 'text':
      return { ...turn, answer: turn.answer + event.delta, status: null };
    case 'chart':
      return { ...turn, charts: [...turn.charts, event.spec] };
    case 'done':
      return { ...turn, state: 'done', status: null };
    case 'error':
      // The server says to discard what streamed before an error.
      return { ...turn, answer: '', charts: [], error: event.message, state: 'error', status: null };
  }
}

/**
 * Keeps the conversation above the routes, so it survives moving between pages, and starts a new one when
 * the signed-in user changes. The server keeps no conversation: each question carries the last few answers.
 */
export function AgentChatProvider({ children }: { children: ReactNode }): JSX.Element {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [owner, setOwner] = useState(uid);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const running = useRef<AbortController | null>(null);
  const nextId = useRef(1);

  if (owner !== uid) {
    setOwner(uid);
    setTurns([]);
    setRemaining(null);
  }

  useEffect(() => () => running.current?.abort(), [uid]);

  const ask = useCallback(
    (question: string) => {
      const text = question.trim();
      if (text === '' || running.current) {
        return;
      }

      const id = nextId.current++;
      const history = turns
        .filter((turn) => turn.state === 'done' && turn.answer !== '')
        .slice(-historyTurns)
        .map((turn) => ({ answer: turn.answer.slice(0, maxAnswerLength), question: turn.question }));
      const controller = new AbortController();
      running.current = controller;
      const patch = (change: (turn: ChatTurn) => ChatTurn): void =>
        setTurns((current) => current.map((turn) => (turn.id === id ? change(turn) : turn)));
      const settle = (change: (turn: ChatTurn) => ChatTurn): void =>
        patch((turn) => (turn.state === 'streaming' ? change(turn) : turn));

      setTurns((current) => [
        ...current,
        { answer: '', charts: [], error: null, id, question: text, state: 'streaming', status: null },
      ]);
      askAgent(
        { history, question: text },
        (event) => {
          patch((turn) => applyEvent(turn, event));
          if (event.type === 'done') {
            setRemaining(event.remaining);
          }
        },
        controller.signal,
      )
        .then(() =>
          settle((turn) =>
            controller.signal.aborted
              ? { ...turn, state: 'stopped', status: null }
              : { ...turn, error: 'The answer was cut off. Try asking again.', state: 'error', status: null },
          ),
        )
        .catch((error: unknown) =>
          settle((turn) =>
            controller.signal.aborted
              ? { ...turn, state: 'stopped', status: null }
              : { ...turn, answer: '', charts: [], error: messageOf(error), state: 'error', status: null },
          ),
        )
        .finally(() => {
          if (running.current === controller) {
            running.current = null;
          }
        });
    },
    [turns],
  );

  const stop = useCallback(() => running.current?.abort(), []);

  const clear = useCallback(() => {
    running.current?.abort();
    running.current = null;
    setTurns([]);
  }, []);

  const value = useMemo<AgentChatValue>(
    () => ({ ask, clear, isBusy: turns.some((turn) => turn.state === 'streaming'), remaining, stop, turns }),
    [ask, clear, remaining, stop, turns],
  );

  return <AgentChatContext value={value}>{children}</AgentChatContext>;
}
