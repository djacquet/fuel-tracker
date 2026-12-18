import { describe, expect, it } from 'vitest';
import {
  combinedKey,
  featuredStations,
  fuelGrades,
  monthlySpend,
  mpgPoints,
  mpgRows,
  priceRows,
  stationPrices,
  stationSlices,
  timeTicks,
  toTime,
  vehicleSlices,
} from '@/dashboard/charts';
import { stationSlots, vehicleSlots } from '@/dashboard/colors';
import { tanksByFillup } from '@/dashboard/metrics';
import type { Station, Vehicle } from '@/lib/api';
import { makeFillup } from '@/test/fillup';

function station(id: number, name: string, address: string | null = null): Station {
  return {
    address,
    brand: null,
    city: null,
    gasBuddyStationId: null,
    id,
    isDesignated: false,
    lat: null,
    lng: null,
    name,
    nickname: null,
    state: null,
  };
}

function vehicle(id: number, name: string): Vehicle {
  return { archived: false, fuelGrade: null, id, make: null, model: null, name, type: 'car', year: null };
}

describe('priceRows', () => {
  const fillups = [
    makeFillup({ id: 1, date: '2024-01-01', gallons: 10, pricePerGallon: 3, stationId: 7 }),
    makeFillup({ id: 2, date: '2024-01-01', gallons: 2, pricePerGallon: 3.6, vehicleId: 2 }),
    makeFillup({ id: 3, date: '2024-01-20', gallons: 10, pricePerGallon: 4, stationId: 8 }),
    makeFillup({ id: 4, date: '2024-01-20', gallons: 5, pricePerGallon: 4.6, stationId: 8 }),
    makeFillup({ id: 5, date: '2024-01-31', gallons: 10, pricePerGallon: 5 }),
  ];

  it('gives each vehicle a price per day, weighted by gallons', () => {
    const rows = priceRows(fillups, false);

    expect(rows.map((row) => row.date)).toEqual(['2024-01-01', '2024-01-20', '2024-01-31']);
    expect(rows[0]?.points.get(2)?.price).toBe(3.6);
    expect(rows[1]?.points.get(1)?.price).toBeCloseTo(4.2, 10);
    expect(rows[1]?.points.get(1)?.stationIds).toEqual([8]);
    expect(rows[1]?.points.has(2)).toBe(false);
  });

  it('averages over the 30 days ending each day', () => {
    const rows = priceRows(fillups, false);

    expect(rows[1]?.points.get(1)?.average).toBeCloseTo((30 + 40 + 23) / 25, 10);
    expect(rows[2]?.points.get(1)?.average).toBeCloseTo((40 + 23 + 50) / 25, 10);
  });

  it('combines the vehicles into one series', () => {
    const point = priceRows(fillups, true)[0]?.points.get(combinedKey);

    expect(point?.price).toBeCloseTo((30 + 7.2) / 12, 10);
    expect(point?.stationIds).toEqual([7]);
  });
});

describe('mpgPoints', () => {
  const mpgs = [30, 31, 29, 50, 30, 30, 32];
  const all = mpgs.map((mpg, index) =>
    makeFillup({
      id: index + 2,
      date: `2024-0${index + 2}-01`,
      gallons: 10,
      milesDriven: mpg * 10,
      mpg,
      odometer: 1000 + mpgs.slice(0, index + 1).reduce((sum, value) => sum + value * 10, 0),
    }),
  );
  all.unshift(makeFillup({ id: 1, date: '2024-01-01', gallons: 10, odometer: 1000 }));
  const tanks = tanksByFillup(all);

  it('flags MPG more than 25% from the median and leaves out the first fill-up', () => {
    const points = mpgPoints(all, all, tanks);

    expect(points.map((point) => point.mpg)).toEqual(mpgs);
    expect(points.filter((point) => point.isOutlier).map((point) => point.mpg)).toEqual([50]);
  });

  it('trends over the last five tanks, even before the filtered range', () => {
    const shown = all.filter((fillup) => fillup.date >= '2024-07-01');
    const points = mpgPoints(shown, all, tanks);

    expect(points.map((point) => point.date)).toEqual(['2024-07-01', '2024-08-01']);
    expect(points[0]?.trend).toBe((31 + 29 + 50 + 30 + 30) / 5);
    expect(points[1]?.trend).toBe((29 + 50 + 30 + 30 + 32) / 5);
  });

  it('groups points by day', () => {
    const other = makeFillup({ id: 20, date: '2024-02-01', mpg: 60, vehicleId: 2 });
    const points = [...mpgPoints(all, all, tanks), ...mpgPoints([other], [other], new Map([[20, { gallons: 1, miles: 60 }]]))];
    const rows = mpgRows(points.toSorted((a, b) => a.time - b.time));

    expect(rows).toHaveLength(7);
    expect([...(rows[0]?.points.keys() ?? [])]).toEqual([1, 2]);
  });
});

describe('stationSlices', () => {
  const stations = [
    station(1, 'Maverik', '100 Main St'),
    station(2, 'Maverik', '9 Oak Ave'),
    station(3, 'Costco'),
    station(4, 'Shell'),
    station(5, 'Chevron'),
    station(6, 'Sinclair'),
    station(7, 'Exxon'),
  ];
  const fillups = [1, 2, 3, 4, 5, 6, 7].map((id) =>
    makeFillup({ id, gallons: 8 - id, stationId: id, totalCost: id * 10 }),
  );

  it('shows the top five and folds the rest into Other, by gallons or dollars', () => {
    const slots = stationSlots(fillups);

    expect(stationSlices(fillups, stations, slots, 'gallons')).toEqual([
      { isOther: false, key: 'station-1', label: 'Maverik · 100 Main St', slot: 0, value: 7 },
      { isOther: false, key: 'station-2', label: 'Maverik · 9 Oak Ave', slot: 1, value: 6 },
      { isOther: false, key: 'station-3', label: 'Costco', slot: 2, value: 5 },
      { isOther: false, key: 'station-4', label: 'Shell', slot: 3, value: 4 },
      { isOther: false, key: 'station-5', label: 'Chevron', slot: 4, value: 3 },
      { isOther: true, key: 'other', label: 'Other', slot: null, value: 3 },
    ]);
    expect(stationSlices(fillups, stations, slots, 'cost').map((slice) => [slice.label, slice.slot])).toEqual([
      ['Exxon', 6],
      ['Sinclair', 5],
      ['Chevron', 4],
      ['Shell', 3],
      ['Costco', 2],
      ['Other', null],
    ]);
  });

  it('keeps colors from the full history and names a sixth station instead of Other', () => {
    const slots = stationSlots(fillups);
    const shown = fillups.filter((fillup) => fillup.id > 1);

    expect(stationSlices(shown, stations, slots, 'gallons').map((slice) => [slice.label, slice.slot])).toEqual([
      ['Maverik', 1],
      ['Costco', 2],
      ['Shell', 3],
      ['Chevron', 4],
      ['Sinclair', 5],
      ['Exxon', 6],
    ]);
  });

  it('puts fill-ups with no station in Other', () => {
    const slices = stationSlices([makeFillup({ gallons: 3 })], stations, new Map(), 'gallons');

    expect(slices).toEqual([{ isOther: true, key: 'other', label: 'Other', slot: null, value: 3 }]);
  });

  it('names only designated stations when some are designated, and folds the rest into Other', () => {
    const designated = stations.map((item) => (item.id === 4 || item.id === 7 ? { ...item, isDesignated: true } : item));

    expect(stationSlices(fillups, designated, new Map(), 'gallons').map((slice) => [slice.label, slice.value])).toEqual([
      ['Shell', 4],
      ['Exxon', 1],
      ['Other', 23],
    ]);
  });
});

describe('featuredStations', () => {
  const stations = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ ...station(id, `Station ${id}`), isDesignated: id !== 1 }));
  const fillups = [1, 2, 3, 4, 5, 6, 7].map((id) => makeFillup({ id, gallons: 10 - id, stationId: id }));

  it('takes up to five designated stations, largest first', () => {
    expect(featuredStations(fillups, stations, (fillup) => fillup.gallons)).toEqual({
      designated: true,
      ids: [2, 3, 4, 5, 6],
    });
  });

  it('falls back to the top five when no designated station is in the fill-ups', () => {
    const shown = fillups.filter((fillup) => fillup.stationId === 1);

    expect(featuredStations(shown, stations, (fillup) => fillup.gallons)).toEqual({ designated: false, ids: [1] });
  });
});

describe('monthlySpend', () => {
  it('totals each month by vehicle and fills empty months with 0', () => {
    const rows = monthlySpend([
      makeFillup({ id: 1, date: '2023-11-20', totalCost: 30 }),
      makeFillup({ id: 2, date: '2023-11-02', totalCost: 10, vehicleId: 2 }),
      makeFillup({ id: 3, date: '2024-01-05', totalCost: 25 }),
    ]);

    expect(rows.map((row) => [row.month, row.total, Object.fromEntries(row.totals)])).toEqual([
      ['2023-11', 40, { 1: 30, 2: 10 }],
      ['2023-12', 0, {}],
      ['2024-01', 25, { 1: 25 }],
    ]);
    expect(rows[1]?.time).toBe(Date.UTC(2023, 11, 1));
  });

  it('is empty without fill-ups', () => {
    expect(monthlySpend([])).toEqual([]);
  });
});

describe('station price comparison', () => {
  const stations = [station(1, 'Costco'), station(2, 'Maverik')];
  const fillups = [
    makeFillup({ id: 1, fuelType: 'Regular', gallons: 9, pricePerGallon: 3, stationId: 1 }),
    makeFillup({ id: 2, fuelType: 'Regular', gallons: 1, pricePerGallon: 4, stationId: 1 }),
    makeFillup({ id: 3, fuelType: 'Regular', gallons: 2, pricePerGallon: 2.9, stationId: 2 }),
    makeFillup({ id: 4, fuelType: 'UNL88', gallons: 3, pricePerGallon: 3.5, stationId: 2 }),
    makeFillup({ id: 5, fuelType: null, gallons: 1, pricePerGallon: 5, stationId: 2 }),
  ];

  it('lists the grades, most gallons first', () => {
    expect(fuelGrades(fillups)).toEqual([
      { gallons: 12, key: 'Regular', label: 'Regular' },
      { gallons: 3, key: 'UNL88', label: 'UNL88' },
      { gallons: 1, key: '', label: 'Not recorded' },
    ]);
  });

  it('weights each station price by gallons within one grade, cheapest first', () => {
    expect(stationPrices(fillups, stations, new Map([[1, 0]]), 'Regular')).toEqual([
      { fillups: 1, gallons: 2, key: 'station-2', label: 'Maverik', price: 2.9, slot: null, stationId: 2 },
      { fillups: 2, gallons: 10, key: 'station-1', label: 'Costco', price: 3.1, slot: 0, stationId: 1 },
    ]);
    expect(stationPrices(fillups, stations, new Map(), 'UNL88').map((bar) => [bar.label, bar.price])).toEqual([
      ['Maverik', 3.5],
    ]);
  });
});

describe('vehicleSlices', () => {
  it('totals cost per vehicle, largest first, keeping each vehicle its color', () => {
    const vehicles = [vehicle(3, 'Truck'), vehicle(1, 'Bike'), vehicle(2, 'Car')];
    const fillups = [
      makeFillup({ id: 1, totalCost: 10, vehicleId: 1 }),
      makeFillup({ id: 2, totalCost: 50, vehicleId: 3 }),
      makeFillup({ id: 3, totalCost: 15, vehicleId: 1 }),
    ];

    expect(vehicleSlices(fillups, vehicles, vehicleSlots(vehicles))).toEqual([
      { isOther: false, key: 'vehicle-3', label: 'Truck', slot: 2, value: 50 },
      { isOther: false, key: 'vehicle-1', label: 'Bike', slot: 0, value: 25 },
    ]);
  });
});

describe('colors', () => {
  it('runs out of palette after eight series', () => {
    const vehicles = Array.from({ length: 9 }, (_, index) => vehicle(index + 1, `V${index + 1}`));

    expect(vehicleSlots(vehicles).get(8)).toBe(7);
    expect(vehicleSlots(vehicles).get(9)).toBeNull();
  });
});

describe('timeTicks', () => {
  it('ticks each month over a short range', () => {
    expect(timeTicks(toTime('2024-01-15'), toTime('2024-04-02'))).toEqual({
      stepMonths: 1,
      ticks: [toTime('2024-02-01'), toTime('2024-03-01'), toTime('2024-04-01')],
    });
  });

  it('widens the step to keep six ticks or fewer', () => {
    expect(timeTicks(toTime('2024-01-01'), toTime('2024-12-31'))).toEqual({
      stepMonths: 2,
      ticks: ['2024-01-01', '2024-03-01', '2024-05-01', '2024-07-01', '2024-09-01', '2024-11-01'].map(toTime),
    });
    expect(timeTicks(toTime('2019-03-04'), toTime('2026-11-30'))).toEqual({
      stepMonths: 24,
      ticks: ['2020-01-01', '2022-01-01', '2024-01-01', '2026-01-01'].map(toTime),
    });
  });
});
