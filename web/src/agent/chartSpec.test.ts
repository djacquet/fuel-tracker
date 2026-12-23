import { describe, expect, it } from 'vitest';
import { fillupsForSpec } from '@/agent/chartSpec';
import { makeFillup } from '@/test/fillup';

const fillups = [
  makeFillup({ id: 1, date: '2023-06-01', fuelType: 'Regular', stationId: 10, vehicleId: 1 }),
  makeFillup({ id: 2, date: '2024-03-01', fuelType: 'Premium', stationId: 11, vehicleId: 1 }),
  makeFillup({ id: 3, date: '2024-07-01', fuelType: 'regular', stationId: null, vehicleId: 2 }),
];

function ids(filters: Parameters<typeof fillupsForSpec>[1]): number[] {
  return fillupsForSpec(fillups, filters).map((fillup) => fillup.id);
}

describe('fillupsForSpec', () => {
  it('leaves every fill-up in without filters', () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ fuelType: null, stationIds: null, vehicleIds: null })).toEqual([1, 2, 3]);
  });

  it('filters by vehicle, station and inclusive dates', () => {
    expect(ids({ vehicleIds: [1] })).toEqual([1, 2]);
    expect(ids({ stationIds: [11, 99] })).toEqual([2]);
    expect(ids({ from: '2024-03-01', to: '2024-07-01' })).toEqual([2, 3]);
  });

  it('matches the fuel type without regard to case', () => {
    expect(ids({ fuelType: 'REGULAR' })).toEqual([1, 3]);
  });
});
