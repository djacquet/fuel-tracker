import { describe, expect, it } from 'vitest';
import { costPerMileByVehicle, kpisOf, tanksByFillup } from '@/dashboard/metrics';
import { makeFillup } from '@/test/fillup';

const first = makeFillup({ id: 1, date: '2024-01-01', odometer: 1000, gallons: 10, totalCost: 40 });
const partial = makeFillup({
  id: 2,
  date: '2024-01-31',
  odometer: 1100,
  gallons: 4,
  isFull: false,
  milesDriven: 100,
  totalCost: 16,
});
const full = makeFillup({
  id: 3,
  date: '2024-02-10',
  odometer: 1300,
  gallons: 6,
  milesDriven: 200,
  mpg: 30,
  totalCost: 24,
});

describe('tanksByFillup', () => {
  it('rolls partial fill-ups into the next full one, in any input order', () => {
    expect([...tanksByFillup([full, partial, first])]).toEqual([[3, { gallons: 10, miles: 300 }]]);
  });

  it('keeps vehicles apart', () => {
    const other = makeFillup({ id: 4, date: '2024-01-15', odometer: 50_000, vehicleId: 2 });

    expect([...tanksByFillup([first, other, partial, full])]).toEqual([[3, { gallons: 10, miles: 300 }]]);
  });

  it('starts over after a missed fill-up', () => {
    const missed = makeFillup({ id: 3, date: '2024-02-10', missedPrevious: true, odometer: 1300 });
    const next = makeFillup({ id: 5, date: '2024-03-01', gallons: 5, mpg: 40, odometer: 1500 });

    expect([...tanksByFillup([first, partial, missed, next])]).toEqual([[5, { gallons: 5, miles: 200 }]]);
  });
});

describe('kpisOf', () => {
  it('adds up cost and gallons, and leaves the first fill-up out of cost per mile', () => {
    const fillups = [first, partial, full];

    expect(kpisOf(fillups, tanksByFillup(fillups))).toEqual({
      averageMpg: 30,
      costPerMile: 40 / 300,
      gallons: 20,
      totalCost: 80,
    });
  });

  it('weights average MPG by distance', () => {
    const long = makeFillup({ id: 6, date: '2024-03-01', gallons: 30, milesDriven: 600, mpg: 20, odometer: 1900 });
    const fillups = [first, partial, full, long];

    expect(kpisOf(fillups, tanksByFillup(fillups)).averageMpg).toBe(900 / 40);
  });

  it('counts a partial from before the date range in the tank it belongs to', () => {
    expect(kpisOf([full], tanksByFillup([first, partial, full])).averageMpg).toBe(30);
  });

  it('has no averages without miles', () => {
    expect(kpisOf([first], tanksByFillup([first]))).toEqual({
      averageMpg: null,
      costPerMile: null,
      gallons: 10,
      totalCost: 40,
    });
  });
});

describe('costPerMileByVehicle', () => {
  it('uses the KPI rule for each vehicle, and null for one without miles', () => {
    const other = makeFillup({ id: 4, date: '2024-01-15', odometer: 50_000, vehicleId: 2 });

    expect(costPerMileByVehicle([first, partial, full, other])).toEqual(
      new Map([
        [1, 40 / 300],
        [2, null],
      ]),
    );
  });
});
