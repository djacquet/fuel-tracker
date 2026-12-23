import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectRealtime, type RealtimeConnection, type RealtimeStatus } from '@/realtime/appSyncClient';

interface SentMessage {
  authorization?: { Authorization: string; host: string };
  channel?: string;
  id?: string;
  type: string;
}

class FakeWebSocket extends EventTarget {
  static instances: FakeWebSocket[] = [];
  closed = false;
  sent: SentMessage[] = [];
  readonly protocols: string[];
  readonly url: string;

  constructor(url: string, protocols: string[]) {
    super();
    this.url = url;
    this.protocols = protocols;
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as SentMessage);
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.dispatchEvent(new Event('close'));
    }
  }

  open(): void {
    this.dispatchEvent(new Event('open'));
  }

  receive(message: object): void {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }

  /** Opens, acknowledges and confirms the subscription; returns the subscription id. */
  subscribe(ack: object = {}): string {
    this.open();
    this.receive({ type: 'connection_ack', ...ack });
    const id = this.sent.find((m) => m.type === 'subscribe')?.id ?? '';
    this.receive({ type: 'subscribe_success', id });
    return id;
  }
}

function socket(index: number): FakeWebSocket {
  const found = FakeWebSocket.instances[index];
  if (!found) {
    throw new Error(`No socket ${index}; ${FakeWebSocket.instances.length} opened`);
  }

  return found;
}

function headerAuth(ws: FakeWebSocket): unknown {
  const header = ws.protocols[1]?.replace(/^header-/, '') ?? '';
  return JSON.parse(atob(header.replace(/-/g, '+').replace(/_/g, '/')));
}

let connection: RealtimeConnection | undefined;
let events: unknown[];
let statuses: RealtimeStatus[];
let tokens: number;

async function connect(): Promise<void> {
  connection = connectRealtime({
    channel: '/fuel/users/user-1/*',
    getToken: async () => `token-${++tokens}`,
    httpHost: 'http.test',
    onEvent: (payload) => events.push(payload),
    onStatus: (status) => statuses.push(status),
    realtimeHost: 'realtime.test',
    webSocket: FakeWebSocket as unknown as typeof WebSocket,
  });
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
  events = [];
  statuses = [];
  tokens = 0;
});

afterEach(() => {
  connection?.close();
  vi.useRealTimers();
});

describe('connectRealtime', () => {
  it('connects with the token in the subprotocol and subscribes after the ack', async () => {
    await connect();
    const ws = socket(0);

    expect(ws.url).toBe('wss://realtime.test/event/realtime');
    expect(ws.protocols[0]).toBe('aws-appsync-event-ws');
    expect(headerAuth(ws)).toEqual({ host: 'http.test', Authorization: 'token-1' });

    ws.open();
    expect(ws.sent).toEqual([{ type: 'connection_init' }]);

    ws.receive({ type: 'connection_ack', connectionTimeoutMs: 300000 });
    expect(ws.sent[1]).toEqual({
      type: 'subscribe',
      id: expect.any(String),
      channel: '/fuel/users/user-1/*',
      authorization: { host: 'http.test', Authorization: 'token-1' },
    });
    expect(statuses).toEqual([]);

    ws.receive({ type: 'subscribe_success', id: ws.sent[1]?.id });
    expect(statuses).toEqual(['connected']);
  });

  it('passes on the parsed events of its own subscription only', async () => {
    await connect();
    const ws = socket(0);
    const id = ws.subscribe();

    ws.receive({ type: 'data', id, event: JSON.stringify({ type: 'fillup.changed', action: 'created' }) });
    ws.receive({ type: 'data', id: 'someone-else', event: JSON.stringify({ type: 'other' }) });
    ws.receive({ type: 'data', id, event: 'not json' });

    expect(events).toEqual([{ type: 'fillup.changed', action: 'created' }]);
  });

  it('reconnects with a fresh token after a close, waiting longer each time', async () => {
    await connect();
    socket(0).close();
    expect(statuses).toEqual(['connecting']);

    await vi.advanceTimersByTimeAsync(999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(headerAuth(socket(1))).toEqual({ host: 'http.test', Authorization: 'token-2' });

    socket(1).close();
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeWebSocket.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWebSocket.instances).toHaveLength(3);
  });

  it('starts the wait over once a connection subscribes', async () => {
    await connect();
    socket(0).close();
    await vi.advanceTimersByTimeAsync(1000);
    socket(1).subscribe();
    socket(1).close();

    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeWebSocket.instances).toHaveLength(3);
    expect(statuses).toEqual(['connecting', 'connected', 'connecting']);
  });

  it('retries when the subscription is refused', async () => {
    await connect();
    socket(0).open();
    socket(0).receive({ type: 'connection_ack' });
    socket(0).receive({ type: 'subscribe_error', id: socket(0).sent[1]?.id, errors: [{ errorType: 'Unauthorized' }] });

    expect(socket(0).closed).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('drops a connection whose keep-alives stop', async () => {
    await connect();
    const ws = socket(0);
    ws.subscribe({ connectionTimeoutMs: 10000 });

    await vi.advanceTimersByTimeAsync(9000);
    ws.receive({ type: 'ka' });
    await vi.advanceTimersByTimeAsync(9000);
    expect(ws.closed).toBe(false);

    await vi.advanceTimersByTimeAsync(1000);
    expect(ws.closed).toBe(true);
    expect(statuses).toEqual(['connected', 'connecting']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('stays closed after close()', async () => {
    await connect();
    socket(0).subscribe();
    connection?.close();

    expect(socket(0).closed).toBe(true);
    await vi.advanceTimersByTimeAsync(60000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses).toEqual(['connected']);
  });

  it('does not connect if closed while the token is on its way', async () => {
    connection = connectRealtime({
      channel: '/fuel/users/user-1/*',
      getToken: async () => 'token',
      httpHost: 'http.test',
      onEvent: () => {},
      onStatus: () => {},
      realtimeHost: 'realtime.test',
      webSocket: FakeWebSocket as unknown as typeof WebSocket,
    });
    connection.close();
    await vi.advanceTimersByTimeAsync(0);

    expect(FakeWebSocket.instances).toHaveLength(0);
  });
});
