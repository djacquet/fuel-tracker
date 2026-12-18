import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Station } from '@/lib/api';
import { Stations } from '@/pages/Stations';
import { makeFillup } from '@/test/fillup';
import { demoUser, renderApp, stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

function station(id: number, name: string, overrides: Partial<Station> = {}): Station {
  return {
    address: null,
    brand: null,
    city: null,
    gasBuddyStationId: String(id),
    id,
    isDesignated: false,
    lat: null,
    lng: null,
    name,
    nickname: null,
    state: null,
    ...overrides,
  };
}

const stations = [
  station(10, 'Maverik', { address: '1 Main St' }),
  station(11, 'Costco #3', { isDesignated: true, nickname: 'Costco' }),
  station(12, 'Sinclair'),
];
const fillups = [
  makeFillup({ id: 1, date: '2024-01-01', gallons: 9, pricePerGallon: 3, stationId: 11 }),
  makeFillup({ id: 2, date: '2024-02-01', gallons: 1, pricePerGallon: 4, stationId: 11 }),
  makeFillup({ id: 3, date: '2024-03-01', gallons: 2, pricePerGallon: 3.5, stationId: 10 }),
];

function renderStations(user = {}): void {
  stubApi({ 'GET /stations': { body: stations }, 'GET /fillups': { body: fillups } });
  renderApp({ auth: user, path: '/stations', routes: { '/stations': <Stations /> } });
}

function cells(name: RegExp): (string | null)[] {
  return within(screen.getByRole('row', { name }))
    .getAllByRole('cell')
    .slice(0, 5)
    .map((cell) => cell.textContent);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Stations', () => {
  it('lists stations by visits with their totals from the fill-ups', async () => {
    renderStations();
    await screen.findByRole('table', { name: 'Stations' });

    expect(cells(/^Costco/)).toEqual(['CostcoDesignatedCostco #3', '2', '10.0', '$3.10', 'Feb 1, 2024']);
    expect(cells(/^Maverik/)).toEqual(['Maverik1 Main St', '1', '2.0', '$3.50', 'Mar 1, 2024']);
    expect(cells(/^Sinclair/)).toEqual(['Sinclair', '0', '—', '—', '—']);
  });

  it('shows demo users no edit or merge', async () => {
    renderStations({ user: demoUser });
    await screen.findByRole('table', { name: 'Stations' });

    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Merge / })).not.toBeInTheDocument();
  });

  it('renames and designates a station', async () => {
    renderStations();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Maverik' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit station' });
    const calls = stubApi({ 'PATCH /stations/10': { body: station(10, 'Maverik', { nickname: 'Home' }) } });

    await userEvent.type(within(dialog).getByLabelText('Nickname'), ' Home ');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Designated station' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls[0]).toEqual({
      body: { isDesignated: true, nickname: 'Home' },
      method: 'PATCH',
      path: '/stations/10',
    });
  });

  it('merges a station into the one picked, after confirming', async () => {
    renderStations();
    await userEvent.click(await screen.findByRole('button', { name: 'Merge Maverik' }));
    const dialog = screen.getByRole('dialog', { name: 'Merge station' });
    expect(dialog).toHaveTextContent('Maverik has 1 fill-up.');
    expect(within(dialog).getByRole('button', { name: 'Merge' })).toBeDisabled();
    const calls = stubApi({ 'POST /stations/10/merge': { body: stations[1] } });

    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Merge into' }), 'Costco');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls[0]).toEqual({ body: { intoStationId: 11 }, method: 'POST', path: '/stations/10/merge' });
  });

  it('keeps the dialog open with the server error', async () => {
    renderStations();
    await userEvent.click(await screen.findByRole('button', { name: 'Merge Maverik' }));
    const dialog = screen.getByRole('dialog', { name: 'Merge station' });
    stubApi({
      'POST /stations/10/merge': { status: 400, body: { errors: { intoStationId: ['That station is gone.'] } } },
    });

    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Merge into' }), 'Sinclair');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('That station is gone.');
  });
});
