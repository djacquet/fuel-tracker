import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Vehicle } from '@/lib/api';
import { VehicleDetail } from '@/pages/VehicleDetail';
import { makeFillup } from '@/test/fillup';
import { renderApp, stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const vehicles: Vehicle[] = [
  { archived: false, fuelGrade: 'UNL88', id: 1, make: 'Honda', model: 'NC750X', name: 'NC750X', type: 'motorcycle', year: 2019 },
  { archived: false, fuelGrade: null, id: 2, make: null, model: null, name: 'Outback', type: 'car', year: null },
  { archived: false, fuelGrade: null, id: 3, make: 'Subaru', model: 'Outback', name: '2020 Subaru Outback', type: 'car', year: 2020 },
];
const fillups = [
  makeFillup({ id: 1, date: '2023-06-01', odometer: 1000, totalCost: 8 }),
  makeFillup({ id: 2, date: '2024-01-01', milesDriven: 140, mpg: 70, odometer: 1140, totalCost: 7 }),
  makeFillup({ id: 3, date: '2024-02-01', odometer: 50_000, totalCost: 35, vehicleId: 2 }),
];

function renderVehicle(id: string, query = ''): void {
  stubApi({ 'GET /vehicles': { body: vehicles }, 'GET /stations': { body: [] }, 'GET /fillups': { body: fillups } });
  renderApp({ path: `/vehicles/${id}${query}`, routes: { '/vehicles/:id': <VehicleDetail /> } });
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Vehicle detail', () => {
  it('scopes the tiles, charts and fill-ups to one vehicle', async () => {
    renderVehicle('1');

    expect(await screen.findByRole('heading', { level: 1, name: 'NC750X' })).toBeInTheDocument();
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$15.00');
    expect(screen.getByRole('region', { name: 'Monthly spend' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Fuel cost by vehicle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'All vehicles' })).not.toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Fill-ups' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).queryByRole('columnheader', { name: 'Vehicle' })).not.toBeInTheDocument();
  });

  it('applies the date range from the URL', async () => {
    renderVehicle('1', '?range=2024');

    await screen.findByRole('heading', { level: 1, name: 'NC750X' });
    expect(screen.getByRole('combobox', { name: 'Date range' })).toHaveValue('2024');
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$7.00');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Date range' }), 'all');
    expect(screen.getByText('Total spent').nextSibling).toHaveTextContent('$15.00');
  });

  it('shows year, make and model only when they differ from the name', async () => {
    renderVehicle('1');

    expect(await screen.findByText('2019 Honda NC750X', { selector: 'span' })).toBeInTheDocument();
  });

  it('does not repeat the name as its year, make and model', async () => {
    renderVehicle('3');

    await screen.findByRole('heading', { level: 1, name: '2020 Subaru Outback' });
    expect(screen.queryByText('2020 Subaru Outback', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('says when the vehicle does not exist', async () => {
    renderVehicle('99');

    expect(await screen.findByText('Vehicle not found.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the dashboard' })).toHaveAttribute('href', '/dashboard');
  });
});
