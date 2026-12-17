import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fillup } from '@/lib/api';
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
      'GET /fillups': { body: [fillup(1, 1), fillup(2, 1), fillup(3, 1)] },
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
    stubApi({ 'GET /vehicles': { body: [] }, 'GET /fillups': { body: [] } });
    renderDashboard();

    expect(await screen.findByText(/Import a GasBuddy CSV/)).toBeInTheDocument();
  });

  it('shows the demo banner and no import for demo users', async () => {
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /fillups': { body: [] } });
    const signInWithGoogle = vi.fn().mockResolvedValue(undefined);
    renderDashboard({ user: demoUser, signInWithGoogle });

    await screen.findByRole('row', { name: /Honda NC750X/ });
    expect(screen.getByRole('complementary', { name: 'Demo mode' })).toHaveTextContent("You're viewing sample data.");
    expect(screen.queryByRole('link', { name: 'Import CSV' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Sign up to track your own' }));
    expect(signInWithGoogle).toHaveBeenCalledOnce();
  });

  it('reports an API failure', async () => {
    stubApi({ 'GET /vehicles': { status: 500, body: {} }, 'GET /fillups': { body: [] } });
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
    stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /fillups': { body: garage } });
    renderDashboard({}, query);
    await screen.findByRole('region', { name: 'Filters' });
  }

  it('totals everything by default', async () => {
    await renderGarage();

    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$50.00');
    expect(screen.getByText('Gallons').nextSibling).toHaveTextContent('14.0');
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

    expect(screen.getByText('Liters').nextSibling).toHaveTextContent('53.0');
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
