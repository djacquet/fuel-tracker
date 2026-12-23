import type { QueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import sampleCsv from '../../../db/samples/mileage-import.csv?raw';
import type { ImportRequest } from '@/lib/api';
import { Import } from '@/pages/Import';
import type { ImportProgress } from '@/realtime/events';
import type { RealtimeContextValue } from '@/realtime/RealtimeContext';
import { demoUser, renderApp, stubApi, type FetchCall } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const honda = {
  id: 7,
  name: '2019 Honda NC750X',
  type: 'motorcycle',
  year: 2019,
  make: 'Honda',
  model: 'NC750X',
  fuelGrade: 'UNL88',
  archived: false,
};

const importResult = {
  inserted: 12,
  duplicates: [{ file: 'sample.csv', rowNumber: 3, vehicle: '2019 Honda NC750X', reasons: ['Already imported.'] }],
  rejected: [],
  vehiclesCreated: ['2019 Honda NC750X'],
  stationsCreated: 4,
};

function renderImport(auth = {}, realtime?: RealtimeContextValue): QueryClient {
  return renderApp({
    auth,
    path: '/import',
    realtime,
    routes: { '/import': <Import />, '/dashboard': <p>Dashboard page</p> },
  });
}

async function toPreview(): Promise<void> {
  await upload({ name: 'sample.csv', text: sampleCsv });
  await screen.findByRole('row', { name: /sample\.csv/ });
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
}

const importId = '3b241101-e2bb-4255-8caf-4136c566a962';

function progress(stage: ImportProgress['stage'], counts: Partial<ImportProgress> = {}): ImportProgress {
  return { at: '2026-12-22T00:00:00Z', importId, stage, type: 'import.progress', ...counts };
}

async function upload(...files: { name: string; text: string }[]): Promise<void> {
  await userEvent.upload(
    screen.getByLabelText('GasBuddy CSV files'),
    files.map((file) => new File([file.text], file.name, { type: 'text/csv' })),
  );
}

function sentRequest(calls: FetchCall[]): ImportRequest {
  const call = calls.find((c) => c.method === 'POST' && c.path === '/imports');
  if (!call) {
    throw new Error('POST /imports was not called');
  }

  return call.body as ImportRequest;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Import', () => {
  it('maps a new vehicle and imports every row with every property', async () => {
    const calls = stubApi({ 'GET /vehicles': { body: [] }, 'POST /imports': { body: importResult } });
    renderImport();

    await upload({ name: 'sample.csv', text: sampleCsv });
    expect(await screen.findByRole('row', { name: /sample\.csv 13 0/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('combobox', { name: 'Vehicle for 2019 Honda NC750X' })).toHaveValue('new');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Type for 2019 Honda NC750X' }), 'motorcycle');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText(/13 rows ready to import/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'First 13 rows' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Import 13 rows' }));

    expect(await screen.findByText('Fill-ups imported')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Duplicates' })).toHaveTextContent('Already imported.');
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/dashboard');

    const request = sentRequest(calls);
    expect(request.vehicles).toEqual([{ name: '2019 Honda NC750X', vehicleId: null, type: 'motorcycle' }]);
    expect(request.rows).toHaveLength(13);
    expect(Object.keys(request.rows[0] ?? {}).sort()).toEqual(
      [
        'address',
        'city',
        'currency',
        'date',
        'file',
        'fuelEconomy',
        'fuelEconomyUnit',
        'fuelType',
        'isFull',
        'location',
        'notes',
        'odometer',
        'quantity',
        'rowNumber',
        'state',
        'stationLink',
        'totalCost',
        'unit',
        'unitPrice',
        'vehicle',
      ],
    );
    expect(request.rows[0]?.notes).toBeNull();
  });

  it('preselects a garage vehicle with the same name and leaves out unreadable rows', async () => {
    const calls = stubApi({ 'GET /vehicles': { body: [honda] }, 'POST /imports': { body: importResult } });
    renderImport();

    const [header = '', first = '', second = ''] = sampleCsv.split(/\r?\n/);
    await upload({ name: 'two.csv', text: [header, first.replace('"8.26"', '"abc"'), second].join('\n') });
    await screen.findByRole('row', { name: /two\.csv 1 1/ });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('combobox', { name: 'Vehicle for 2019 Honda NC750X' })).toHaveValue('7');
    expect(screen.queryByRole('combobox', { name: 'Type for 2019 Honda NC750X' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('region', { name: 'Unreadable' })).toHaveTextContent("Total Cost 'abc' is not a number.");
    await userEvent.click(screen.getByRole('button', { name: 'Import 1 row' }));
    await screen.findByText('Fill-ups imported');

    const request = sentRequest(calls);
    expect(request.vehicles).toEqual([{ name: '2019 Honda NC750X', vehicleId: 7, type: null }]);
    expect(request.rows.map((row) => row.rowNumber)).toEqual([3]);
  });

  it('flags rows that break the import rules but still sends them', async () => {
    stubApi({ 'GET /vehicles': { body: [] } });
    renderImport();

    const [header = '', first = ''] = sampleCsv.split(/\r?\n/);
    await upload({ name: 'dup.csv', text: [header, first, first].join('\n') });
    await screen.findByRole('row', { name: /dup\.csv 2 0/ });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('region', { name: 'Flagged' })).toHaveTextContent('Same date and odometer as dup.csv row 2.');
    expect(screen.getByRole('button', { name: 'Import 2 rows' })).toBeEnabled();
  });

  it('blocks a file with missing columns', async () => {
    stubApi({ 'GET /vehicles': { body: [] } });
    renderImport();

    await upload({ name: 'other.csv', text: 'Date,Amount\n2024-01-01,5' });

    expect(await screen.findByText(/Missing columns/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('shows the API error when the import fails', async () => {
    stubApi({
      'GET /vehicles': { body: [] },
      'POST /imports': { status: 409, body: { title: 'Another import changed this garage at the same time. Try again.' } },
    });
    renderImport();

    await upload({ name: 'sample.csv', text: sampleCsv });
    await screen.findByRole('row', { name: /sample\.csv/ });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Import 13 rows' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Another import changed this garage');
  });

  it('sends an import id and refreshes vehicles, fill-ups and stations afterwards', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(importId);
    const calls = stubApi({ 'GET /vehicles': { body: [] }, 'POST /imports': { body: importResult } });
    const queryClient = renderImport();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await toPreview();
    await userEvent.click(screen.getByRole('button', { name: 'Import 13 rows' }));
    await screen.findByText('Fill-ups imported');

    expect(sentRequest(calls).importId).toBe(importId);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ['vehicles'],
      ['fillups'],
      ['stations'],
    ]);
  });

  it("shows the server's stages for this import while it runs", async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(importId);
    let finish = (): void => {};
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    stubApi({ 'GET /vehicles': { body: [] }, 'POST /imports': { body: importResult, wait } });
    const imports = new Map([
      [importId, [progress('received', { rows: 13 }), progress('validated', { valid: 12, rejected: 1 })]],
      ['other-import', [progress('finished', { importId: 'other-import' })]],
    ]);
    renderImport({}, { imports, isConnected: true });

    await toPreview();
    await userEvent.click(screen.getByRole('button', { name: 'Import 13 rows' }));

    const stages = screen.getByRole('list', { name: 'Import progress' });
    expect(Array.from(stages.querySelectorAll('li'), (li) => li.textContent)).toEqual([
      'Received 13 rows',
      'Validated: 12 valid, 1 rejected',
      'Saved',
      'Finished',
    ]);
    finish();
    expect(await screen.findByText('Fill-ups imported')).toBeInTheDocument();
  });

  it('shows only "Importing…" when real-time is off', async () => {
    let finish = (): void => {};
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    stubApi({ 'GET /vehicles': { body: [] }, 'POST /imports': { body: importResult, wait } });
    renderImport();

    await toPreview();
    await userEvent.click(screen.getByRole('button', { name: 'Import 13 rows' }));

    expect(screen.getByRole('button', { name: 'Importing…' })).toBeDisabled();
    expect(screen.queryByRole('list', { name: 'Import progress' })).not.toBeInTheDocument();
    finish();
    await screen.findByText('Fill-ups imported');
  });

  it('sends demo users back to the dashboard', () => {
    stubApi({ 'GET /vehicles': { body: [] } });
    renderImport({ user: demoUser });

    expect(screen.getByText('Dashboard page')).toBeInTheDocument();
  });
});
