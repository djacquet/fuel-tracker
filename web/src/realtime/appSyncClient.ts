import { z } from 'zod';

/** AppSync's default when connection_ack leaves it out. */
const defaultKeepAliveTimeoutMs = 300_000;
const firstRetryDelayMs = 1_000;
const maxRetryDelayMs = 30_000;

const messageSchema = z.object({
  connectionTimeoutMs: z.number().optional(),
  event: z.unknown().optional(),
  id: z.string().optional(),
  type: z.string(),
});

export type RealtimeStatus = 'connected' | 'connecting';

export interface RealtimeOptions {
  /** One channel, such as `/fuel/users/{uid}/*`. */
  channel: string;
  /** A Firebase ID token, fetched again for every connection attempt. */
  getToken: () => Promise<string>;
  httpHost: string;
  /** Each event's payload, parsed from JSON but not validated. */
  onEvent: (payload: unknown) => void;
  onStatus: (status: RealtimeStatus) => void;
  realtimeHost: string;
  /** Tests pass a fake. */
  webSocket?: typeof WebSocket;
}

export interface RealtimeConnection {
  close: () => void;
}

function base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function parseJson(text: unknown): unknown {
  if (typeof text !== 'string') {
    return text;
  }

  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Subscribes to one AppSync Events channel over a WebSocket and keeps it open: it reconnects with a fresh
 * token after a close, an error or missed keep-alives, waiting 1 s, 2 s, 4 s ... up to 30 s between tries.
 */
export function connectRealtime(options: RealtimeOptions): RealtimeConnection {
  const { channel, getToken, httpHost, onEvent, onStatus, realtimeHost } = options;
  const WebSocketImpl = options.webSocket ?? WebSocket;
  let closed = false;
  let failures = 0;
  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  function drop(current: WebSocket): void {
    if (closed || socket !== current) {
      return;
    }

    socket = null;
    clearTimeout(watchdog);
    current.close();
    onStatus('connecting');
    const delay = Math.min(maxRetryDelayMs, firstRetryDelayMs * 2 ** failures);
    failures += 1;
    retryTimer = setTimeout(() => void open(), delay);
  }

  async function open(): Promise<void> {
    let token: string;
    try {
      token = await getToken();
    } catch {
      token = '';
    }

    if (closed) {
      return;
    }

    const authorization = { host: httpHost, Authorization: token };
    const subscriptionId = crypto.randomUUID();
    const current = new WebSocketImpl(`wss://${realtimeHost}/event/realtime`, [
      'aws-appsync-event-ws',
      `header-${base64Url(JSON.stringify(authorization))}`,
    ]);
    socket = current;
    let keepAliveTimeoutMs = defaultKeepAliveTimeoutMs;

    const resetWatchdog = (): void => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => drop(current), keepAliveTimeoutMs);
    };

    current.addEventListener('open', () => current.send(JSON.stringify({ type: 'connection_init' })));
    current.addEventListener('close', () => drop(current));
    current.addEventListener('error', () => drop(current));
    current.addEventListener('message', (e: MessageEvent) => {
      if (socket !== current) {
        return;
      }

      const message = messageSchema.safeParse(parseJson(e.data));
      if (!message.success) {
        return;
      }

      switch (message.data.type) {
        case 'connection_ack':
          keepAliveTimeoutMs = message.data.connectionTimeoutMs ?? defaultKeepAliveTimeoutMs;
          resetWatchdog();
          current.send(JSON.stringify({ type: 'subscribe', id: subscriptionId, channel, authorization }));
          break;
        case 'ka':
          resetWatchdog();
          break;
        case 'subscribe_success':
          failures = 0;
          onStatus('connected');
          break;
        case 'data':
          resetWatchdog();
          if (message.data.id === subscriptionId) {
            const payload = parseJson(message.data.event);
            if (payload !== undefined) {
              onEvent(payload);
            }
          }
          break;
        case 'connection_error':
        case 'subscribe_error':
        case 'error':
          drop(current);
          break;
      }
    });
  }

  void open();

  return {
    close: (): void => {
      closed = true;
      clearTimeout(retryTimer);
      clearTimeout(watchdog);
      socket?.close();
      socket = null;
    },
  };
}
