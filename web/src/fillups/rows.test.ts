import { describe, expect, it } from 'vitest';
import { fillupRows, searchRows } from '@/fillups/rows';
import type { Station, Vehicle } from '@/lib/api';
import { makeFillup } from '@/test/fillup';

const stations: Station[] = [
  {
    address: null,
    brand: null,
    city: null,
    gasBuddyStationId: '10',
    id: 10,
    isDesignated: false,
    lat: null,
    lng: null,
    name: 'Maverik',
    nickname: 'Corner Maverik',
    state: null,
  },
];
const vehicles: Vehicle[] = [
  { archived: false, fuelGrade: null, id: 1, make: null, model: null, name: 'Outback', type: 'car', year: null },
];

const rows = fillupRows(
  [
    makeFillup({ id: 1, date: '2024-01-01', odometer: 100, notes: 'Road trip' }),
    makeFillup({ id: 2, date: '2024-02-01', odometer: 400, stationId: 10 }),
    makeFillup({ id: 3, date: '2024-02-01', odometer: 300, mpgMismatch: true, vehicleId: 9 }),
  ],
  stations,
  vehicles,
);

describe('fillupRows', () => {
  it('names vehicles and stations, newest first', () => {
    expect(rows.map((row) => [row.fillup.id, row.vehicle, row.station])).toEqual([
      [2, 'Outback', 'Corner Maverik'],
      [3, 'Vehicle 9', ''],
      [1, 'Outback', ''],
    ]);
  });
});

describe('searchRows', () => {
  it('matches station or notes, ignoring case', () => {
    expect(searchRows(rows, 'corner', false).map((row) => row.fillup.id)).toEqual([2]);
    expect(searchRows(rows, ' ROAD ', false).map((row) => row.fillup.id)).toEqual([1]);
    expect(searchRows(rows, '', false)).toHaveLength(3);
  });

  it('keeps only MPG mismatches when flagged only', () => {
    expect(searchRows(rows, '', true).map((row) => row.fillup.id)).toEqual([3]);
    expect(searchRows(rows, 'road', true)).toEqual([]);
  });
});
