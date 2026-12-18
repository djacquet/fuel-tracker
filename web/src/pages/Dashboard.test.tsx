import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fillup, Station } from '@/lib/api';
import { Dashboard } from '@/pages/Dashboard';
import { makeFillup } from '@/test/fillup';
import { demoUser, renderApp, stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const vehicles = [
  { id: 1, name: '2019 Honda NC750X', type: 'motorcycle', year: 2019, make: 'Honda', model: 'NC750X', fuelGrade: 'UNL88', archived: false },
  { id: 2, name: '2015 Subaru Outback', type: 'car', year: 2015, make: 'Subaru', model: 'Outback', fuelGrade: null, archived: false },
];

function fillup(id: number, vehicleId: number): Fillup {
  return makeFillup({ id, odometer: 1000 + id, vehicleId });
}

function renderDashboard(user = {}, query = ''): void {
  renderApp({ auth: user, path: `/dashboard${query}`, routes: { '/dashboard': <Dashboard /> } });
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Dashboard', () => {
  it('lists vehicles with their fill-up counts', async () => {
    stubApi({
      'GET /vehicles': { body: vehicles },
      'GET /stations': { body: [] }, 'GET /fillups': { body: [fillup(1, 1), fillup(2, 1), fillup(3, 1)] },
    });
    renderDashboard();

    const honda = await screen.findByRole('row', { name: /Honda NC750X/ });
    expect(honda).toHaveTextContent('motorcycle');
    expect(honda).toHaveTextContent('3');
    expect(screen.getByRole('row', { name: /Subaru Outback/ })).toHaveTextContent('0');
    expect(screen.getByRole('link', { name: 'Import CSV' })).toHaveAttribute('href', '/import');
    expect(screen.queryByRole('complementary', { name: 'Demo mode' })).not.toBeInTheDocument();
  });

  it('suggests an import when the garage is empty', async () => {
    stubApi({ 'GET /vehicles': { body: [] }, 'GET /stations': { body: [] }, 'GET /fillups': { body: [] } });
    renderDashboard();

    expect(await screen.findByText(/Import a GasBuddy CSV/)).toBeInTheDocument();
  });

  it('shows the demo banner and no import for demo users', async () => {
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /stations': { body: [] }, 'GET /fillups': { body: [] } });
    const signInWithGoogle = vi.fn().mockResolvedValue(undefined);
    renderDashboard({ user: demoUser, signInWithGoogle });

    await screen.findByRole('row', { name: /Honda NC750X/ });
    expect(screen.getByRole('complementary', { name: 'Demo mode' })).toHaveTextContent("You're viewing sample data.");
    expect(screen.queryByRole('link', { name: 'Import CSV' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Sign up to track your own' }));
    expect(signInWithGoogle).toHaveBeenCalledOnce();
  });

  it('reports an API failure', async () => {
    stubApi({ 'GET /vehicles': { status: 500, body: {} }, 'GET /stations': { body: [] }, 'GET /fillups': { body: [] } });
    renderDashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the API.');
  });
});

describe('Dashboard filters', () => {
  const garage = [
    makeFillup({ id: 1, date: '2023-01-01', gallons: 2, odometer: 1000, totalCost: 8 }),
    makeFillup({ id: 2, date: '2024-01-01', gallons: 2, milesDriven: 140, mpg: 70, odometer: 1140, totalCost: 7 }),
    makeFillup({ id: 3, date: '2024-02-01', gallons: 10, odometer: 50_000, totalCost: 35, vehicleId: 2 }),
  ];

  async function renderGarage(query = ''): Promise<void> {
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /stations': { body: [] }, 'GET /fillups': { body: garage } });
    renderDashboard({}, query);
    await screen.findByRole('region', { name: 'Filters' });
  }

  it('totals everything by default', async () => {
    await renderGarage();

    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$50.00');
    expect(screen.getByText('Gallons', { selector: 'dt' }).nextSibling).toHaveTextContent('14.0');
    expect(screen.getByText('Average MPG').nextSibling).toHaveTextContent('70.0');
    expect(screen.getByText('Cost per mile').nextSibling).toHaveTextContent('$0.050');
  });

  it('applies the filters in the URL to the tiles and the table', async () => {
    await renderGarage('?range=2024&vehicle=1');

    expect(screen.getByRole('combobox', { name: 'Date range' })).toHaveValue('2024');
    expect(screen.getByRole('checkbox', { name: '2019 Honda NC750X' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'All vehicles' })).not.toBeChecked();
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$7.00');
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      '2019 Honda NC750X',
      'motorcycle',
      'UNL88',
      '1',
    ]);
  });

  it('updates the tiles when filters change', async () => {
    await renderGarage();

    await userEvent.click(screen.getByRole('checkbox', { name: '2015 Subaru Outback' }));
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$35.00');
    expect(screen.getByText('Average MPG').nextSibling).toHaveTextContent('Not enough data');

    await userEvent.click(screen.getByRole('checkbox', { name: '2019 Honda NC750X' }));
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$50.00');

    await userEvent.click(screen.getByRole('checkbox', { name: 'All vehicles' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Date range' }), '2023');
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$8.00');
  });

  it('switches units and remembers the choice', async () => {
    await renderGarage();

    await userEvent.click(screen.getByRole('radio', { name: 'Metric' }));

    expect(screen.getByText('Liters', { selector: 'dt' }).nextSibling).toHaveTextContent('53.0');
    expect(screen.getByText('Average L/100 km').nextSibling).toHaveTextContent('3.4');
    expect(screen.getByText('Cost per km').nextSibling).toHaveTextContent('$0.031');
    expect(localStorage.getItem('units')).toBe('metric');
  });

  it('offers to clear filters that match nothing', async () => {
    await renderGarage('?range=custom&from=2025-02-01&to=2025-01-01');
    expect(screen.getByRole('alert')).toHaveTextContent('The start date is after the end date.');
    expect(screen.getByRole('status')).toHaveTextContent('No fill-ups match these filters.');

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$50.00');
  });

  it('ignores a vehicle that is not in the garage', async () => {
    await renderGarage('?vehicle=99');

    expect(screen.getByRole('checkbox', { name: 'All vehicles' })).toBeChecked();
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$50.00');
  });
});

describe('Dashboard charts', () => {
  const stations: Station[] = [
    [10, 'Maverik'],
    [11, 'Costco'],
  ].map(([id, name]) => ({
    address: null,
    brand: null,
    city: null,
    gasBuddyStationId: String(id),
    id: Number(id),
    isDesignated: false,
    lat: null,
    lng: null,
    name: String(name),
    nickname: null,
    state: null,
  }));
  const garage = [
    makeFillup({ id: 1, date: '2024-01-01', gallons: 2, odometer: 1000, pricePerGallon: 4, stationId: 10, totalCost: 8 }),
    makeFillup({
      id: 2,
      date: '2024-01-20',
      gallons: 2,
      milesDriven: 140,
      mpg: 70,
      odometer: 1140,
      pricePerGallon: 3.5,
      stationId: 11,
      totalCost: 7,
    }),
    makeFillup({
      id: 3,
      date: '2024-02-01',
      gallons: 10,
      odometer: 50_000,
      pricePerGallon: 3.5,
      stationId: 10,
      totalCost: 35,
      vehicleId: 2,
    }),
  ];

  async function openTable(title: string, query = ''): Promise<HTMLElement> {
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /stations': { body: stations }, 'GET /fillups': { body: garage } });
    renderDashboard({}, query);
    const chart = await screen.findByRole('region', { name: title });
    await userEvent.click(within(chart).getByRole('radio', { name: 'Table' }));
    return chart;
  }

  function cells(chart: HTMLElement): (string | null)[] {
    return within(chart)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
  }

  it('tables fuel cost by vehicle with the total', async () => {
    const chart = await openTable('Fuel cost by vehicle');

    expect(cells(chart)).toEqual([
      '2015 Subaru Outback', '$35.00', '70%',
      '2019 Honda NC750X', '$15.00', '30%',
      'Total', '$50.00', '100%',
    ]);
  });

  it('tables fuel by station in gallons or dollars', async () => {
    const chart = await openTable('Fuel by station');
    expect(cells(chart)).toEqual(['Maverik', '12.0', '86%', 'Costco', '2.0', '14%', 'Total', '14.0', '100%']);

    await userEvent.click(within(chart).getByRole('radio', { name: 'Dollars' }));
    expect(cells(chart)).toEqual(['Maverik', '$43.00', '86%', 'Costco', '$7.00', '14%', 'Total', '$50.00', '100%']);
  });

  it('tables prices newest first, with the station and 30-day average', async () => {
    const chart = await openTable('Price over time');

    expect(cells(chart)).toEqual([
      'Feb 1, 2024', '2015 Subaru Outback', 'Maverik', '$3.50', '$3.50',
      'Jan 20, 2024', '2019 Honda NC750X', 'Costco', '$3.50', '$3.75',
      'Jan 1, 2024', '2019 Honda NC750X', 'Maverik', '$4.00', '$4.00',
    ]);

    await userEvent.click(screen.getByRole('radio', { name: 'Metric' }));
    expect(within(chart).getByRole('columnheader', { name: 'Per liter' })).toBeInTheDocument();
    expect(cells(chart)[3]).toBe('$0.92');
  });

  it('tables MPG for full fill-ups after the first', async () => {
    const chart = await openTable('MPG over time');

    expect(cells(chart)).toEqual(['Jan 20, 2024', '2019 Honda NC750X', '70.0', '70.0', '']);
  });

  it('tables monthly spend by vehicle, newest month first', async () => {
    const chart = await openTable('Monthly spend');

    expect(cells(chart)).toEqual([
      'Feb 2024', '$0.00', '$35.00', '$35.00',
      'Jan 2024', '$15.00', '$0.00', '$15.00',
    ]);
  });

  it('links each vehicle to its page with the date range', async () => {
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /stations': { body: stations }, 'GET /fillups': { body: garage } });
    renderDashboard({}, '?range=2024&vehicle=1');

    expect(await screen.findByRole('link', { name: '2019 Honda NC750X' })).toHaveAttribute(
      'href',
      '/vehicles/1?range=2024',
    );
  });

  it('keeps a vehicle its color when the others are filtered out', async () => {
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /stations': { body: stations }, 'GET /fillups': { body: garage } });
    renderDashboard({}, '?vehicle=2');
    const chart = await screen.findByRole('region', { name: 'Fuel cost by vehicle' });

    const subaru = within(within(chart).getByRole('list', { name: 'Legend' })).getByText('2015 Subaru Outback');
    expect(subaru.parentElement?.querySelector('rect')).toHaveAttribute('fill', 'var(--chart-2)');
  });
});
