import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from '@/pages/Dashboard';
import { demoUser, renderApp, stubApi } from '@/test/renderApp';

vi.mock('@/lib/env', () => ({ env: { VITE_API_BASE_URL: 'http://api.test' } }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));

const vehicles = [
  { id: 1, name: '2019 Honda NC750X', type: 'motorcycle', year: 2019, make: 'Honda', model: 'NC750X', fuelGrade: 'UNL88', archived: false },
  { id: 2, name: '2015 Subaru Outback', type: 'car', year: 2015, make: 'Subaru', model: 'Outback', fuelGrade: null, archived: false },
];

function fillup(id: number, vehicleId: number): object {
  return {
    id,
    vehicleId,
    stationId: null,
    date: '2024-01-01',
    odometer: 1000 + id,
    gallons: 2,
    pricePerGallon: 4,
    totalCost: 8,
    currency: 'USD',
    fuelType: null,
    isFull: true,
    missedPrevious: false,
    gasBuddyMpg: null,
    notes: null,
    mpg: null,
    milesDriven: null,
    costPerMile: null,
    mpgMismatch: false,
  };
}

function renderDashboard(user = {}): void {
  renderApp({ auth: user, path: '/dashboard', routes: { '/dashboard': <Dashboard /> } });
}

afterEach(() => {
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
