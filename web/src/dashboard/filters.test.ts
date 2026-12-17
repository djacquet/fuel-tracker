import { describe, expect, it } from 'vitest';
import { dateBounds, filterFillups, parseFilters, toSearchParams, yearsOf, type Filters } from '@/dashboard/filters';
import { makeFillup } from '@/test/fillup';

const none: Filters = { from: null, range: 'all', to: null, vehicleIds: [] };
const today = '2026-12-16';

describe('filters in the URL', () => {
  it.each<Filters>([
    none,
    { ...none, range: '12m', vehicleIds: [2, 5] },
    { ...none, range: '2024' },
    { ...none, from: '2024-02-01', range: 'custom', to: '2024-03-01' },
    { ...none, from: '2024-02-01', range: 'custom' },
  ])('survive a round trip: %o', (filters) => {
    expect(parseFilters(new URLSearchParams(toSearchParams(filters).toString()))).toEqual(filters);
  });

  it('leave the URL empty when nothing is filtered', () => {
    expect(toSearchParams(none).toString()).toBe('');
  });

  it('ignore values they cannot read', () => {
    const unreadable = new URLSearchParams('range=soon&from=2024-01-01&vehicle=x&vehicle=-1&vehicle=3&vehicle=3');

    expect(parseFilters(unreadable)).toEqual({ ...none, vehicleIds: [3] });
    expect(parseFilters(new URLSearchParams('range=custom&from=2024-02-31&to='))).toEqual({ ...none, range: 'custom' });
  });
});

describe('filterFillups', () => {
  const fillups = [
    makeFillup({ id: 1, date: '2023-12-31' }),
    makeFillup({ id: 2, date: '2024-01-01', vehicleId: 2 }),
    makeFillup({ id: 3, date: '2024-12-31' }),
    makeFillup({ id: 4, date: '2025-12-16' }),
  ];
  const ids = (filters: Partial<Filters>): number[] =>
    filterFillups(fillups, { ...none, ...filters }, today).map((fillup) => fillup.id);

  it('filters by date, including both ends', () => {
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ range: '2024' })).toEqual([2, 3]);
    expect(ids({ range: '12m' })).toEqual([4]);
    expect(ids({ from: '2023-12-31', range: 'custom', to: '2024-01-01' })).toEqual([1, 2]);
    expect(ids({ range: 'custom', to: '2023-12-31' })).toEqual([1]);
  });

  it('filters by vehicle', () => {
    expect(ids({ vehicleIds: [2] })).toEqual([2]);
    expect(ids({ vehicleIds: [1, 2] })).toEqual([1, 2, 3, 4]);
  });

  it('counts 12 months back from a leap day', () => {
    expect(dateBounds({ ...none, range: '12m' }, '2024-02-29').from).toBe('2023-02-29');
  });

  it('lists the years with fill-ups, newest first', () => {
    expect(yearsOf(fillups)).toEqual(['2025', '2024', '2023']);
  });
});
