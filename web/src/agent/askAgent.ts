import { z } from 'zod';
import { SseParser, type SseMessage } from '@/agent/sse';
import { postForStream } from '@/lib/api';

/** Match AgentOptions in the API. */
export const maxQuestionLength = 500;
export const maxAnswerLength = 4000;
export const historyTurns = 6;

/** The dashboard charts an answer can draw; matches AgentToolbox.ChartKinds in the API. */
export const chartKinds = [
  'price',
  'mpg',
  'monthlySpend',
  'stationShare',
  'vehicleCost',
  'stationPrice',
  'costPerMile',
  'priceVsMpg',
] as const;

const chartFiltersSchema = z.object({
  from: z.iso.date().nullish(),
  fuelType: z.string().nullish(),
  stationIds: z.array(z.number()).nullish(),
  to: z.iso.date().nullish(),
  vehicleIds: z.array(z.number()).nullish(),
});

export type ChartFilters = z.infer<typeof chartFiltersSchema>;

const chartSpecSchema = z.object({
  filters: chartFiltersSchema,
  kind: z.enum(chartKinds),
  title: z.string(),
});

export type ChartSpec = z.infer<typeof chartSpecSchema>;

const agentEventSchema = z.discriminatedUnion('type', [
  z.object({ label: z.string(), tool: z.string(), type: z.literal('status') }),
  z.object({ delta: z.string(), type: z.literal('text') }),
  z.object({ spec: chartSpecSchema, type: z.literal('chart') }),
  z.object({ remaining: z.number(), runId: z.number(), type: z.literal('done') }),
  z.object({ code: z.string(), message: z.string(), type: z.literal('error') }),
]);

export type AgentEvent = z.infer<typeof agentEventSchema>;

export interface AskExchange {
  answer: string;
  question: string;
}

export interface AskRequest {
  history: AskExchange[];
  question: string;
}

/** Messages for refusals that come without a problem title, such as the per-minute rate limiter's. */
const refusalMessages: Partial<Record<number, string>> = {
  403: 'Your demo session has ended. Reload the page to start a new one.',
  429: "You're asking too quickly. Wait a minute and try again.",
};

/** Reads one event; an event it doesn't know, or that doesn't match its schema, is skipped. */
export function parseAgentEvent(message: SseMessage): AgentEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(message.data);
  } catch {
    return null;
  }

  const event = agentEventSchema.safeParse(typeof data === 'object' && data !== null ? { ...data, type: message.event } : null);
  return event.success ? event.data : null;
}

/**
 * Asks the agent and calls `onEvent` for each event as it streams in. Resolves when the stream ends,
 * or when `signal` aborts; throws an ApiError when the API refuses the question before answering.
 */
export async function askAgent(
  request: AskRequest,
  onEvent: (event: AgentEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await postForStream('/agent/ask', request, signal, refusalMessages);
  if (!response.body) {
    throw new Error('The assistant sent an empty response.');
  }

  const reader = response.body.getReader();
  const stopReading = (): void => {
    void reader.cancel();
  };
  signal.addEventListener('abort', stopReading, { once: true });
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      for (const message of parser.push(done ? decoder.decode() : decoder.decode(value, { stream: true }))) {
        const event = parseAgentEvent(message);
        if (event) {
          onEvent(event);
        }
      }

      if (done) {
        return;
      }
    }
  } finally {
    signal.removeEventListener('abort', stopReading);
  }
}
