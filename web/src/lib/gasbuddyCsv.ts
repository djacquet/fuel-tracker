import Papa from 'papaparse';
import { z } from 'zod';
import type { ImportRow } from '@/lib/api';

/** Columns an export must have; the rest may be missing and are sent as null. Matches GasBuddyCsvReader in the API. */
export const requiredColumns = [
  'Date (UTC)',
  'Location',
  'Total Cost',
  'Currency',
  'Quantity',
  'Unit',
  'Vehicle',
  'Unit Price',
  'Odometer',
  'Fillup',
] as const;

const columnByField = {
  date: 'Date (UTC)',
  location: 'Location',
  stationLink: 'Station Link',
  address: 'Address',
  city: 'City',
  state: 'State',
  totalCost: 'Total Cost',
  currency: 'Currency',
  fuelType: 'Fuel Type',
  quantity: 'Quantity',
  unit: 'Unit',
  vehicle: 'Vehicle',
  unitPrice: 'Unit Price',
  odometer: 'Odometer',
  fuelEconomy: 'Fuel Economy',
  fuelEconomyUnit: 'Fuel Economy Unit',
  fillup: 'Fillup',
  notes: 'Notes',
} as const;

type RawRow = Record<keyof typeof columnByField, string>;

const numberPattern = /^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d*)?$|^[+-]?\.\d+$/;

function numberField(column: string): z.ZodType<number, string> {
  return z.string().transform((value, context) => {
    const trimmed = value.trim();
    if (!numberPattern.test(trimmed)) {
      context.issues.push({ code: 'custom', message: `${column} '${value}' is not a number.`, input: value });
      return z.NEVER;
    }

    return Number(trimmed.replaceAll(',', ''));
  });
}

function textField(): z.ZodType<string, string> {
  return z.string().transform((value) => value.trim());
}

function optionalField(): z.ZodType<string | null, string> {
  return z.string().transform((value) => (value.trim().length > 0 ? value.trim() : null));
}

const rawRowSchema = z.object({
  date: z.string().transform((value, context) => {
    const date = value.trim().slice(0, 10);
    if (!z.iso.date().safeParse(date).success) {
      context.issues.push({ code: 'custom', message: `Date (UTC) '${value}' is not a date.`, input: value });
      return z.NEVER;
    }

    return date;
  }),
  location: textField(),
  stationLink: optionalField(),
  address: optionalField(),
  city: optionalField(),
  state: optionalField(),
  totalCost: numberField('Total Cost'),
  currency: textField(),
  fuelType: optionalField(),
  quantity: numberField('Quantity'),
  unit: textField(),
  vehicle: textField(),
  unitPrice: numberField('Unit Price'),
  odometer: numberField('Odometer'),
  fuelEconomy: optionalField(),
  fuelEconomyUnit: optionalField(),
  fillup: z.string().transform((value, context) => {
    const answer = value.trim().toLowerCase();
    if (answer !== 'yes' && answer !== 'no') {
      context.issues.push({ code: 'custom', message: `Fillup '${value}' is not Yes or No.`, input: value });
      return z.NEVER;
    }

    return answer === 'yes';
  }),
  notes: optionalField(),
});

export interface RowProblem {
  file: string;
  rowNumber: number;
  vehicle: string;
  reasons: string[];
}

export interface ParsedFile {
  name: string;
  /** Problems with the file as a whole, such as missing columns; when present, rows is empty. */
  errors: string[];
  rows: ImportRow[];
  /** Rows that could not be turned into an ImportRow; these are never sent. */
  unparseable: RowProblem[];
}

export async function readGasBuddyFile(file: File): Promise<ParsedFile> {
  return parseGasBuddyCsv(file.name, await file.text());
}

export function parseGasBuddyCsv(name: string, csv: string): ParsedFile {
  const text = csv.startsWith('﻿') ? csv.slice(1) : csv;
  const records: { line: number; fields: string[]; errors: string[] }[] = [];
  let start = 0;
  let line = 1;

  Papa.parse<string[]>(text, {
    step: (result) => {
      records.push({ line, fields: result.data, errors: result.errors.map((error) => error.message) });
      const end = result.meta.cursor;
      for (let i = start; i < end; i++) {
        if (text.charCodeAt(i) === 10) {
          line++;
        }
      }

      start = end;
    },
  });

  const header = records[0];
  if (!header) {
    return { name, errors: ['The file is empty.'], rows: [], unparseable: [] };
  }

  const columns = new Map<string, number>();
  header.fields.forEach((column, index) => {
    if (!columns.has(column.trim())) {
      columns.set(column.trim(), index);
    }
  });
  const missing = requiredColumns.filter((column) => !columns.has(column));
  if (missing.length > 0) {
    return { name, errors: [`Missing columns: ${missing.join(', ')}.`], rows: [], unparseable: [] };
  }

  const rows: ImportRow[] = [];
  const unparseable: RowProblem[] = [];
  for (const record of records.slice(1)) {
    if (record.fields.every((field) => field.trim().length === 0)) {
      continue;
    }

    const cell = (column: string): string => {
      const index = columns.get(column);
      return index === undefined ? '' : (record.fields[index] ?? '');
    };
    const raw: RawRow = {
      date: cell(columnByField.date),
      location: cell(columnByField.location),
      stationLink: cell(columnByField.stationLink),
      address: cell(columnByField.address),
      city: cell(columnByField.city),
      state: cell(columnByField.state),
      totalCost: cell(columnByField.totalCost),
      currency: cell(columnByField.currency),
      fuelType: cell(columnByField.fuelType),
      quantity: cell(columnByField.quantity),
      unit: cell(columnByField.unit),
      vehicle: cell(columnByField.vehicle),
      unitPrice: cell(columnByField.unitPrice),
      odometer: cell(columnByField.odometer),
      fuelEconomy: cell(columnByField.fuelEconomy),
      fuelEconomyUnit: cell(columnByField.fuelEconomyUnit),
      fillup: cell(columnByField.fillup),
      notes: cell(columnByField.notes),
    };
    const result = rawRowSchema.safeParse(raw);
    if (record.errors.length > 0 || !result.success) {
      unparseable.push({
        file: name,
        rowNumber: record.line,
        vehicle: raw.vehicle.trim(),
        reasons: [...record.errors, ...(result.success ? [] : result.error.issues.map((issue) => issue.message))],
      });
      continue;
    }

    const { fillup, ...values } = result.data;
    rows.push({ file: name, rowNumber: record.line, ...values, isFull: fillup });
  }

  return { name, errors: [], rows, unparseable };
}

/**
 * The browser's checks before import: blank names, amounts of 0 or less, duplicates
 * (same vehicle, date and odometer) and odometer readings out of order. Flagged rows are
 * still sent; the API applies the same rules and reports them as duplicates or rejected.
 */
export function flagRows(rows: ImportRow[]): RowProblem[] {
  const reasons = new Map<ImportRow, string[]>();
  const flag = (row: ImportRow, reason: string): void => {
    reasons.set(row, [...(reasons.get(row) ?? []), reason]);
  };

  for (const row of rows) {
    if (row.vehicle.length === 0) {
      flag(row, 'Vehicle is required.');
    }

    if (row.location.length === 0) {
      flag(row, 'Location is required.');
    }

    if (row.quantity <= 0) {
      flag(row, 'Quantity must be greater than 0.');
    }

    if (row.unitPrice <= 0) {
      flag(row, 'Unit Price must be greater than 0.');
    }

    if (row.totalCost <= 0) {
      flag(row, 'Total Cost must be greater than 0.');
    }
  }

  const byVehicle = new Map<string, ImportRow[]>();
  for (const row of rows) {
    const group = byVehicle.get(row.vehicle);
    if (group) {
      group.push(row);
    } else {
      byVehicle.set(row.vehicle, [row]);
    }
  }

  for (const vehicleRows of byVehicle.values()) {
    const seen = new Map<string, ImportRow>();
    const candidates: ImportRow[] = [];
    for (const row of vehicleRows) {
      const key = `${row.date}|${Math.round(row.odometer)}`;
      const first = seen.get(key);
      if (first) {
        flag(row, `Same date and odometer as ${first.file} row ${first.rowNumber}.`);
      } else {
        seen.set(key, row);
        candidates.push(row);
      }
    }

    for (const row of outOfOrder(candidates)) {
      flag(row, `Odometer ${row.odometer} is out of order with this vehicle's other fill-ups.`);
    }
  }

  return rows
    .filter((row) => reasons.has(row))
    .map((row) => ({
      file: row.file ?? '',
      rowNumber: row.rowNumber,
      vehicle: row.vehicle,
      reasons: reasons.get(row) ?? [],
    }));
}

interface OdometerRun {
  row: ImportRow;
  odometer: number;
  length: number;
  /** Odometer of the run's first row. */
  start: number;
  previous: OdometerRun | null;
}

/**
 * Rows outside the longest run whose odometer increases with date. Between equally long runs
 * the one spanning the fewest miles wins, because a typo usually stretches the range; after
 * that, the earliest. ImportPlanner in the API does the same.
 */
function outOfOrder(rows: ImportRow[]): ImportRow[] {
  const sorted = rows.toSorted((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer);
  const runs: OdometerRun[] = [];
  let longest: OdometerRun | null = null;

  for (const row of sorted) {
    const odometer = Math.round(row.odometer);
    const run: OdometerRun = { row, odometer, length: 1, start: odometer, previous: null };
    for (const earlier of runs) {
      const length = earlier.length + 1;
      if (
        earlier.odometer < odometer &&
        (length > run.length || (length === run.length && earlier.start > run.start))
      ) {
        run.length = length;
        run.start = earlier.start;
        run.previous = earlier;
      }
    }

    runs.push(run);
    if (
      longest === null ||
      run.length > longest.length ||
      (run.length === longest.length && run.odometer - run.start < longest.odometer - longest.start)
    ) {
      longest = run;
    }
  }

  const kept = new Set<ImportRow>();
  for (let run = longest; run !== null; run = run.previous) {
    kept.add(run.row);
  }

  return sorted.filter((row) => !kept.has(row));
}
