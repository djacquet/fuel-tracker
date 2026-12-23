import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AgentChatProvider } from '@/agent/AgentChatProvider';
import { AppPage } from '@/components/AppPage';
import { auth } from '@/lib/firebase';
import { makeFillup } from '@/test/fillup';
import { demoUser, renderApp, sse, stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const vehicles = [
  { id: 1, name: '2019 Honda NC750X', type: 'motorcycle', year: 2019, make: 'Honda', model: 'NC750X', fuelGrade: null, archived: false },
];

const garage = {
  'GET /fillups': {
    body: [
      makeFillup({ id: 1, date: '2024-01-01', odometer: 1000, pricePerGallon: 3 }),
      makeFillup({ id: 2, date: '2024-02-01', milesDriven: 140, mpg: 70, odometer: 1140, pricePerGallon: 4 }),
    ],
  },
  'GET /stations': { body: [] },
  'GET /vehicles': { body: vehicles },
};

function renderPage(withChat = true, user = {}): void {
  Object.assign(auth, { currentUser: { getIdToken: async () => 'id-token', isAnonymous: false, uid: 'user-1' } });
  const page = <AppPage title="Fill-ups">content</AppPage>;
  renderApp({ auth: user, path: '/fillups', routes: { '/fillups': withChat ? <AgentChatProvider>{page}</AgentChatProvider> : page } });
}

async function openChat(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
  // The panel loads on first open.
  await screen.findByRole('textbox', { name: 'Question' });
  return screen.getByRole('dialog');
}

async function ask(question: string): Promise<void> {
  await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), `${question}{Enter}`);
}

// The panel and its charts load on first open; loading them up front keeps the first test inside findBy's timeout.
beforeAll(async () => {
  await import('@/agent/ChatPanel');
}, 30_000);

afterEach(() => {
  Object.assign(auth, { currentUser: null });
  vi.unstubAllGlobals();
});

describe('Ask', () => {
  it('is hidden where no chat provider is mounted', () => {
    stubApi({});
    renderPage(false);

    expect(screen.queryByRole('button', { name: 'Ask' })).not.toBeInTheDocument();
  });

  it('streams an answer with markdown and shows the questions left', async () => {
    let release = (): void => {};
    stubApi({
      'POST /agent/ask': {
        stream: [
          sse('status', { label: 'Adding up the numbers', tool: 'aggregate' }),
          new Promise((resolve) => (release = resolve)),
          sse('text', { delta: 'You spent **$23.80** ' }),
          sse('text', { delta: 'in 2023.' }),
          sse('done', { remaining: 19, runId: 1 }),
        ],
      },
    });
    renderPage();
    const dialog = await openChat();

    await userEvent.click(within(dialog).getByRole('button', { name: 'How much did I spend on fuel in the last 12 months?' }));

    expect(await within(dialog).findByRole('status')).toHaveTextContent('Adding up the numbers');
    expect(within(dialog).getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    release();
    expect(await within(dialog).findByText('$23.80', { selector: 'strong' })).toBeInTheDocument();
    expect(within(dialog).getByText(/in 2023\./)).toBeInTheDocument();
    expect(within(dialog).getByText('19 questions left today')).toBeInTheDocument();
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
  });

  it('sends earlier answers as history', async () => {
    const calls = stubApi({
      'POST /agent/ask': { stream: [sse('text', { delta: 'About $24.' }), sse('done', { remaining: 18, runId: 1 })] },
    });
    renderPage();
    const dialog = await openChat();

    await ask('How much in 2023?');
    await within(dialog).findByText('About $24.');
    await ask('And 2022?');
    await within(dialog).findByText('18 questions left today');

    expect(calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { history: [], question: 'How much in 2023?' },
      { history: [{ answer: 'About $24.', question: 'How much in 2023?' }], question: 'And 2022?' },
    ]);
  });

  it('discards streamed text when the run fails', async () => {
    stubApi({
      'POST /agent/ask': {
        stream: [sse('text', { delta: 'Half an answ' }), sse('error', { code: 'timeout', message: 'That took too long. Try a simpler question.' })],
      },
    });
    renderPage();
    const dialog = await openChat();

    await ask('Everything at once?');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('That took too long. Try a simpler question.');
    expect(within(dialog).queryByText('Half an answ')).not.toBeInTheDocument();
  });

  it('shows why the API refused the question', async () => {
    stubApi({
      'POST /agent/ask': {
        status: 429,
        body: { title: 'The demo allows 10 questions a day. Sign in to ask about your own garage.', remaining: 0 },
      },
    });
    renderPage(true, { user: demoUser });
    const dialog = await openChat();

    expect(within(dialog).getByRole('heading', { name: 'Ask about the demo garage' })).toBeInTheDocument();
    await ask('One more?');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The demo allows 10 questions a day.');
  });

  it('draws a chart the answer asks for', async () => {
    stubApi({
      ...garage,
      'POST /agent/ask': {
        stream: [
          sse('chart', { spec: { filters: { vehicleIds: [1] }, kind: 'priceVsMpg', title: 'NC750X price and MPG' } }),
          sse('text', { delta: 'No clear link.' }),
          sse('done', { remaining: 17, runId: 1 }),
        ],
      },
    });
    renderPage();
    const dialog = await openChat();

    await ask('Does price change my MPG?');

    expect(await within(dialog).findByText('NC750X price and MPG')).toBeInTheDocument();
    const chart = await within(dialog).findByRole('region', { name: 'Price vs MPG' });
    await userEvent.click(within(chart).getByRole('radio', { name: 'Table' }));
    expect(within(chart).getByRole('row', { name: /Feb 1, 2024/ })).toHaveTextContent('$3.00');
  });

  it('stops an answer and starts a new conversation', async () => {
    stubApi({
      'POST /agent/ask': { stream: [sse('text', { delta: 'Working on it' }), new Promise(() => {})] },
    });
    renderPage();
    const dialog = await openChat();

    await ask('Slow question?');
    await within(dialog).findByText('Working on it');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stop' }));

    expect(await within(dialog).findByText('Stopped.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'New conversation' }));
    expect(within(dialog).queryByText('Slow question?')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Try one of these, or ask your own:')).toBeInTheDocument();
  });
});
