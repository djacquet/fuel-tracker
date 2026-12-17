import type { Fillup } from '@/lib/api';

export function makeFillup(overrides: Partial<Fillup> = {}): Fillup {
  return {
    id: 1,
    vehicleId: 1,
    stationId: null,
    date: '2024-01-01',
    odometer: 1000,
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
    ...overrides,
  };
}
