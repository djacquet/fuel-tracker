import { z } from 'zod';
import type { Fillup } from '@/lib/api';

/** "all", "12m", a year such as "2024", or "custom", which uses from and to. */
const rangeSchema = z.union([z.enum(['12m', 'all', 'custom']), z.string().regex(/^\d{4}$/)]);

export interface Filters {
  /** First day, for a custom range only; null leaves that end open. */
  from: string | null;
  range: string;
  /** Last day, for a custom range only; null leaves that end open. */
  to: string | null;
  /** Empty means every vehicle. */
  vehicleIds: number[];
}

interface DateBounds {
  from: string | null;
  to: string | null;
}

const dateSchema = z.iso.date().nullable().catch(null);

/** Reads the filters from the page's query string; anything it can't read falls back to no filter. */
export function parseFilters(params: URLSearchParams): Filters {
  const range = rangeSchema.catch('all').parse(params.get('range'));
  const isCustom = range === 'custom';
  return {
    from: isCustom ? dateSchema.parse(params.get('from')) : null,
    range,
    to: isCustom ? dateSchema.parse(params.get('to')) : null,
    vehicleIds: [...new Set(params.getAll('vehicle').map(Number))].filter((id) => Number.isInteger(id) && id > 0),
  };
}

export function toSearchParams(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.range !== 'all') {
    params.set('range', filters.range);
  }

  if (filters.range === 'custom') {
    if (filters.from) {
      params.set('from', filters.from);
    }

    if (filters.to) {
      params.set('to', filters.to);
    }
  }

  for (const id of filters.vehicleIds) {
    params.append('vehicle', String(id));
  }

  return params;
}

/** The first and last day a filter covers. Dates are yyyy-MM-dd, so they compare as text. */
export function dateBounds(filters: Filters, today: string): DateBounds {
  switch (filters.range) {
    case 'all':
      return { from: null, to: null };
    case '12m':
      return { from: `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, to: null };
    case 'custom':
      return { from: filters.from, to: filters.to };
    default:
      return { from: `${filters.range}-01-01`, to: `${filters.range}-12-31` };
  }
}

export function filterFillups(fillups: Fillup[], filters: Filters, today: string): Fillup[] {
  const { from, to } = dateBounds(filters, today);
  return fillups.filter(
    (fillup) =>
      (filters.vehicleIds.length === 0 || filters.vehicleIds.includes(fillup.vehicleId)) &&
      (from === null || fillup.date >= from) &&
      (to === null || fillup.date <= to),
  );
}

/** Years that have fill-ups, newest first. */
export function yearsOf(fillups: Fillup[]): string[] {
  return [...new Set(fillups.map((fillup) => fillup.date.slice(0, 4)))].sort().reverse();
}

/** Today in the visitor's time zone, as yyyy-MM-dd. */
export function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${String(now.getDate()).padStart(2, '0')}`;
}
