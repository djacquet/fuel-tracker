import { afterEach, describe, expect, it, vi } from 'vitest';
import { askAgent, parseAgentEvent, type AgentEvent } from '@/agent/askAgent';
import { ApiError } from '@/lib/api';
import { clearDemoPass, saveDemoPass } from '@/lib/demoPass';
import { auth } from '@/lib/firebase';
import { sse, stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

function signIn(isAnonymous: boolean): void {
  Object.assign(auth, { currentUser: { getIdToken: async () => 'id-token', isAnonymous, uid: 'anon-1' } });
}

function sentHeaders(): Headers {
  return new Headers(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.headers);
}

async function collect(): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  await askAgent({ history: [], question: 'How much?' }, (event) => events.push(event), new AbortController().signal);
  return events;
}

afterEach(() => {
  clearDemoPass('pass-1');
  Object.assign(auth, { currentUser: null });
  vi.unstubAllGlobals();
});

describe('parseAgentEvent', () => {
  it('reads each kind of event, taking the type from the event name', () => {
    expect(parseAgentEvent({ data: '{"tool":"aggregate","label":"Adding up"}', event: 'status' })).toEqual({
      label: 'Adding up',
      tool: 'aggregate',
      type: 'status',
    });
    expect(parseAgentEvent({ data: '{"runId":3,"remaining":9}', event: 'done' })).toEqual({
      remaining: 9,
      runId: 3,
      type: 'done',
    });
    expect(
      parseAgentEvent({
        data: '{"spec":{"kind":"mpg","title":"MPG in 2024","filters":{"vehicleIds":[1],"from":"2024-01-01"}}}',
        event: 'chart',
      }),
    ).toEqual({
      spec: { filters: { from: '2024-01-01', vehicleIds: [1] }, kind: 'mpg', title: 'MPG in 2024' },
      type: 'chart',
    });
  });

  it('skips bad JSON, unknown events and events that miss fields', () => {
    expect(parseAgentEvent({ data: '{"delta":', event: 'text' })).toBeNull();
    expect(parseAgentEvent({ data: '{"delta":"x"}', event: 'thinking' })).toBeNull();
    expect(parseAgentEvent({ data: '{"runId":3}', event: 'done' })).toBeNull();
    expect(parseAgentEvent({ data: '"text"', event: 'text' })).toBeNull();
    expect(parseAgentEvent({ data: '{"spec":{"kind":"radar","title":"x","filters":{}}}', event: 'chart' })).toBeNull();
  });
});

describe('askAgent', () => {
  it('posts the question and history and streams the events in order', async () => {
    signIn(false);
    const calls = stubApi({
      'POST /agent/ask': {
        stream: [sse('status', { label: 'Adding up the numbers', tool: 'aggregate' }), 'event: text\ndata: {"del', 'ta":"$23.80"}\n\n', sse('done', { remaining: 19, runId: 1 })],
      },
    });

    const events = await collect();

    expect(calls[0]?.body).toEqual({ history: [], question: 'How much?' });
    expect(sentHeaders().get('Authorization')).toBe('Bearer id-token');
    expect(sentHeaders().get('Accept')).toBe('text/event-stream');
    expect(sentHeaders().has('X-Demo-Pass')).toBe(false);
    expect(events.map((event) => event.type)).toEqual(['status', 'text', 'done']);
    expect(events[1]).toEqual({ delta: '$23.80', type: 'text' });
  });

  it('sends the demo pass for demo visitors', async () => {
    signIn(true);
    saveDemoPass({ expiresAt: new Date(Date.now() + 3_600_000).toISOString(), pass: 'pass-1', uid: 'anon-1' });
    stubApi({ 'POST /agent/ask': { stream: [sse('done', { remaining: 9, runId: 1 })] } });

    await collect();

    expect(sentHeaders().get('X-Demo-Pass')).toBe('pass-1');
  });

  it('throws the problem title when the API refuses', async () => {
    signIn(false);
    stubApi({ 'POST /agent/ask': { status: 429, body: { title: 'Wait for the answer to your last question first.' } } });

    await expect(collect()).rejects.toThrow(new ApiError('Wait for the answer to your last question first.', 429));
  });

  it('explains a rate-limit refusal that has no body', async () => {
    signIn(false);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 429 })));

    await expect(collect()).rejects.toThrow("You're asking too quickly. Wait a minute and try again.");
  });

  it('stops reading when aborted', async () => {
    signIn(false);
    let release = (): void => {};
    stubApi({
      'POST /agent/ask': {
        stream: [sse('status', { label: 'Reading fill-ups', tool: 'query_fillups' }), new Promise((resolve) => (release = resolve))],
      },
    });
    const controller = new AbortController();
    const events: AgentEvent[] = [];

    const asking = askAgent({ history: [], question: 'How much?' }, (event) => {
      events.push(event);
      controller.abort();
    }, controller.signal);

    await expect(asking).resolves.toBeUndefined();
    expect(events).toHaveLength(1);
    release();
  });
});
