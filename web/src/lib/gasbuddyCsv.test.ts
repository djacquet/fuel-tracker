import { describe, expect, it } from 'vitest';
import sampleCsv from '../../../db/samples/mileage-import.csv?raw';
import type { ImportRow } from '@/lib/api';
import { flagRows, parseGasBuddyCsv } from '@/lib/gasbuddyCsv';

const header =
  '"Date (UTC)","Location","Station Link","Address","City","State","Country","Total Cost","Currency","Fuel Type","Quantity","Unit","Vehicle","Unit Price","Odometer","Fuel Economy","Fuel Economy Unit","Fillup","Notes"';

function csv(...rows: string[]): string {
  return [header, ...rows].join('\r\n');
}

function row(overrides: Partial<ImportRow> = {}): ImportRow {
  return {
    file: 'a.csv',
    rowNumber: 2,
    date: '2024-01-01',
    vehicle: 'Car',
    location: 'Maverik',
    stationLink: null,
    address: null,
    city: null,
    state: null,
    totalCost: 30,
    currency: 'USD',
    fuelType: null,
    quantity: 10,
    unit: 'gallons',
    unitPrice: 3,
    odometer: 1000,
    fuelEconomy: null,
    fuelEconomyUnit: null,
    isFull: true,
    notes: null,
    ...overrides,
  };
}

describe('parseGasBuddyCsv', () => {
  it('reads the sample export', () => {
    const parsed = parseGasBuddyCsv('sample.csv', sampleCsv);

    expect(parsed.errors).toEqual([]);
    expect(parsed.unparseable).toEqual([]);
    expect(parsed.rows).toHaveLength(13);
    expect(parsed.rows[0]).toEqual({
      file: 'sample.csv',
      rowNumber: 2,
      date: '2024-09-07',
      vehicle: '2019 Honda NC750X',
      location: 'Sinclair',
      stationLink: 'https://www.gasbuddy.com/station/87591',
      address: '3905 Wasatch Blvd',
      city: 'Holladay-Cottonwood',
      state: 'UT',
      totalCost: 8.26,
      currency: 'USD',
      fuelType: 'UNL88',
      quantity: 1.967,
      unit: 'gallons',
      unitPrice: 4.2,
      odometer: 2031,
      fuelEconomy: '72.6',
      fuelEconomyUnit: 'MPG',
      isFull: true,
      notes: null,
    });
    expect(parsed.rows.at(-1)).toMatchObject({
      rowNumber: 14,
      fuelEconomy: 'missingPrevious',
      fuelEconomyUnit: null,
      notes: 'Primer for beginning of year',
    });
  });

  it('reports missing columns', () => {
    const parsed = parseGasBuddyCsv('bad.csv', '"Date (UTC)","Location"\r\n"2024-01-01","X"');

    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]).toContain('Missing columns: Total Cost, Currency');
  });

  it('reports an empty file', () => {
    expect(parseGasBuddyCsv('empty.csv', '').errors).toEqual(['The file is empty.']);
  });

  it('skips blank lines, strips a byte order mark and counts lines inside quoted notes', () => {
    const parsed = parseGasBuddyCsv(
      'notes.csv',
      '﻿' +
        csv(
          '"2024-02-01 00:00:00","A","","","","","US","1,234.50","USD","","3","liters","Car","4.00",1200,"","","No","two\nlines"',
          '',
          '"2024-01-01 00:00:00","B","","","","","US","20","USD","","5","gallons","Car","4.00",1000,"","","yes",',
        ),
    );

    expect(parsed.unparseable).toEqual([]);
    expect(parsed.rows.map((r) => r.rowNumber)).toEqual([2, 5]);
    expect(parsed.rows[0]).toMatchObject({ totalCost: 1234.5, unit: 'liters', isFull: false, notes: 'two\nlines' });
    expect(parsed.rows[1]).toMatchObject({ isFull: true, stationLink: null, notes: null });
  });

  it('marks rows it cannot read as unparseable and keeps the rest', () => {
    const parsed = parseGasBuddyCsv(
      'mixed.csv',
      csv(
        '"Feb 1","A","","","","","US","abc","USD","","3","gallons","Car","4.00",1200,"","","Maybe",',
        '"2024-01-01 00:00:00","B","","","","","US","20","USD","","5","gallons","Car","4.00",1000,"","","Yes",',
      ),
    );

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.unparseable).toEqual([
      {
        file: 'mixed.csv',
        rowNumber: 2,
        vehicle: 'Car',
        reasons: [
          "Date (UTC) 'Feb 1' is not a date.",
          "Total Cost 'abc' is not a number.",
          "Fillup 'Maybe' is not Yes or No.",
        ],
      },
    ]);
  });
});

describe('flagRows', () => {
  it('passes clean rows', () => {
    expect(
      flagRows([row({ rowNumber: 2, date: '2024-02-01', odometer: 1200 }), row({ rowNumber: 3, odometer: 1000 })]),
    ).toEqual([]);
  });

  it('flags blanks and amounts of 0 or less', () => {
    expect(flagRows([row({ location: '', quantity: 0, unitPrice: -1, totalCost: 0 })])[0]?.reasons).toEqual([
      'Location is required.',
      'Quantity must be greater than 0.',
      'Unit Price must be greater than 0.',
      'Total Cost must be greater than 0.',
    ]);
  });

  it('flags a duplicate of an earlier row for the same vehicle only', () => {
    const flags = flagRows([
      row({ rowNumber: 2 }),
      row({ rowNumber: 3, file: 'b.csv' }),
      row({ rowNumber: 4, vehicle: 'Bike' }),
    ]);

    expect(flags).toEqual([
      { file: 'b.csv', rowNumber: 3, vehicle: 'Car', reasons: ['Same date and odometer as a.csv row 2.'] },
    ]);
  });

  it('flags only the mistyped odometer, not its neighbors', () => {
    const flags = flagRows([
      row({ rowNumber: 2, date: '2024-04-01', odometer: 1300 }),
      row({ rowNumber: 3, date: '2024-03-01', odometer: 9999 }),
      row({ rowNumber: 4, date: '2024-02-01', odometer: 1100 }),
      row({ rowNumber: 5, date: '2024-01-01', odometer: 1000 }),
    ]);

    expect(flags.map((flag) => flag.rowNumber)).toEqual([3]);
    expect(flags[0]?.reasons[0]).toContain('Odometer 9999 is out of order');
  });

  it.each([
    { odometers: [1000, 1100, 9999, 1300], expected: 9999 },
    { odometers: [1000, 500, 1100], expected: 500 },
    { odometers: [1000, 1200, 1100, 1300], expected: 1100 },
    { odometers: [1100, 1000], expected: 1000 },
  ])('keeps the smallest odometer range, then the earliest, when runs tie: $odometers', ({ odometers, expected }) => {
    const flags = flagRows(
      odometers.map((odometer, index) => row({ rowNumber: index + 2, date: `2024-01-0${index + 1}`, odometer })),
    );

    expect(flags.map((flag) => odometers[flag.rowNumber - 2])).toEqual([expected]);
  });
});
