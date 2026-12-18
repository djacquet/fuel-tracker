import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { Fillups } from '@/pages/Fillups';
import { makeFillup } from '@/test/fillup';
import { demoUser, renderApp, stubApi, type FetchCall } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const vehicles: Vehicle[] = [
  { archived: false, fuelGrade: null, id: 1, make: null, model: null, name: 'Outback', type: 'car', year: null },
  { archived: false, fuelGrade: null, id: 2, make: null, model: null, name: 'NC750X', type: 'motorcycle', year: null },
];
const stations: Station[] = [
  {
    address: null,
    brand: null,
    city: null,
    gasBuddyStationId: '10',
    id: 10,
    isDesignated: false,
    lat: null,
    lng: null,
    name: 'Maverik',
    nickname: null,
    state: null,
  },
];
const garage: Fillup[] = [
  makeFillup({ id: 1, date: '2024-01-05', gallons: 12, odometer: 1000, stationId: 10, totalCost: 42 }),
  makeFillup({
    id: 2,
    date: '2024-02-05',
    gallons: 10,
    gasBuddyMpg: 33,
    mpg: 30,
    mpgMismatch: true,
    notes: 'Road trip',
    odometer: 1300,
    totalCost: 35,
  }),
  makeFillup({ id: 3, date: '2024-03-05', gallons: 3, odometer: 5000, totalCost: 12, vehicleId: 2 }),
];

function renderFillups(user = {}, query = '', fillups = garage): FetchCall[] {
  const calls = stubApi({
    'GET /vehicles': { body: vehicles },
    'GET /stations': { body: stations },
    'GET /fillups': { body: fillups },
  });
  renderApp({ auth: user, path: `/fillups${query}`, routes: { '/fillups': <Fillups /> } });
  return calls;
}

async function dates(): Promise<string[]> {
  const table = await screen.findByRole('table', { name: 'Fill-ups' });
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]?.textContent ?? '');
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Fill-ups', () => {
  it('lists fill-ups newest first and sorts by a column', async () => {
    renderFillups();

    expect(await dates()).toEqual(['Mar 5, 2024', 'Feb 5, 2024', 'Jan 5, 2024']);

    await userEvent.click(screen.getByRole('button', { name: 'Gallons' }));
    expect(await dates()).toEqual(['Jan 5, 2024', 'Feb 5, 2024', 'Mar 5, 2024']);
    expect(screen.getByRole('columnheader', { name: 'Gallons' })).toHaveAttribute('aria-sort', 'descending');

    await userEvent.click(screen.getByRole('button', { name: 'Gallons' }));
    expect(await dates()).toEqual(['Mar 5, 2024', 'Feb 5, 2024', 'Jan 5, 2024']);
  });

  it('applies the filter bar, the search and flagged only', async () => {
    renderFillups({}, '?vehicle=1');
    expect(await dates()).toEqual(['Feb 5, 2024', 'Jan 5, 2024']);

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search station and notes' }), 'maverik');
    expect(await dates()).toEqual(['Jan 5, 2024']);

    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search station and notes' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Flagged only' }));
    expect(await dates()).toEqual(['Feb 5, 2024']);
    expect(screen.getByRole('row', { name: /Feb 5, 2024/ })).toHaveTextContent('GasBuddy 33.0');
  });

  it('pages 50 fill-ups at a time', async () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      makeFillup({ id: index + 1, date: `2024-01-${String((index % 28) + 1).padStart(2, '0')}`, odometer: 1000 + index }),
    );
    renderFillups({}, '', many);

    await screen.findByRole('table', { name: 'Fill-ups' });
    expect(screen.getAllByRole('row')).toHaveLength(51);
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByRole('row')).toHaveLength(11);
  });

  it('shows demo users no write buttons', async () => {
    renderFillups({ user: demoUser });

    await screen.findByRole('table', { name: 'Fill-ups' });
    expect(screen.queryByRole('button', { name: 'Add fill-up' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete / })).not.toBeInTheDocument();
  });
});

describe('Fill-up form', () => {
  async function fillForm(): Promise<HTMLElement> {
    await userEvent.click(await screen.findByRole('button', { name: 'Add fill-up' }));
    const dialog = screen.getByRole('dialog', { name: 'Add fill-up' });
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Vehicle' }), 'Outback');
    await userEvent.clear(within(dialog).getByLabelText('Date'));
    await userEvent.type(within(dialog).getByLabelText('Date'), '2024-03-01');
    await userEvent.type(within(dialog).getByLabelText('Odometer'), '900');
    await userEvent.type(within(dialog).getByLabelText('Gallons'), '9.5');
    await userEvent.type(within(dialog).getByLabelText('Price per gallon'), '3.4');
    await userEvent.type(within(dialog).getByLabelText('Total cost'), '32.3');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Station' }), 'Maverik');
    return dialog;
  }

  it('checks fields before sending', async () => {
    const calls = renderFillups();
    await userEvent.click(await screen.findByRole('button', { name: 'Add fill-up' }));
    const dialog = screen.getByRole('dialog', { name: 'Add fill-up' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await within(dialog).findByText('Choose a vehicle.')).toBeInTheDocument();
    expect(within(dialog).getByText('Gallons must be greater than 0.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Gallons')).toHaveAttribute('aria-invalid', 'true');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('shows rule errors from the server on their fields', async () => {
    renderFillups();
    const dialog = await fillForm();
    stubApi({
      'POST /fillups': {
        status: 400,
        body: { title: 'One or more validation errors occurred.', errors: { odometer: ['Odometer 900 is below 1300.'] } },
      },
    });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await within(dialog).findByText('Odometer 900 is below 1300.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Odometer')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog', { name: 'Add fill-up' })).toBeInTheDocument();
  });

  it('adds a fill-up, closes and refetches', async () => {
    renderFillups();
    const dialog = await fillForm();
    const calls = stubApi({
      'POST /fillups': { status: 201, body: makeFillup({ id: 9 }) },
      'GET /fillups': { body: garage },
      'GET /stations': { body: stations },
    });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    expect(await screen.findByRole('table', { name: 'Fill-ups' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls[0]).toEqual({
      body: {
        date: '2024-03-01',
        fuelType: null,
        gallons: 9.5,
        isFull: true,
        missedPrevious: false,
        notes: null,
        odometer: 900,
        pricePerGallon: 3.4,
        stationId: 10,
        totalCost: 32.3,
        vehicleId: 1,
      },
      method: 'POST',
      path: '/fillups',
    });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(
      expect.arrayContaining(['GET /fillups', 'GET /stations']),
    );
  });

  it('edits a fill-up without its vehicle', async () => {
    renderFillups();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Outback, Feb 5, 2024' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit fill-up' });
    expect(within(dialog).queryByRole('combobox', { name: 'Vehicle' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Notes')).toHaveValue('Road trip');
    const calls = stubApi({ 'PUT /fillups/2': { body: garage[1] } });

    await userEvent.clear(within(dialog).getByLabelText('Notes'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls[0]?.method).toBe('PUT');
    expect(calls[0]?.body).toMatchObject({ notes: null, odometer: 1300 });
    expect(calls[0]?.body).not.toHaveProperty('vehicleId');
  });

  it('deletes a fill-up after confirming', async () => {
    renderFillups();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete NC750X, Mar 5, 2024' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete fill-up?' });
    expect(dialog).toHaveTextContent('NC750X, Mar 5, 2024 at 5000.');
    const calls = stubApi({ 'DELETE /fillups/3': { status: 204, body: null } });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls[0]).toMatchObject({ method: 'DELETE', path: '/fillups/3' });
  });
});
