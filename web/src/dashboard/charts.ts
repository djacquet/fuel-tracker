import type { Slot } from '@/dashboard/colors';
import type { Tank } from '@/dashboard/metrics';
import type { Fillup, Station, Vehicle } from '@/lib/api';

const dayMs = 86_400_000;

/** The series key for the price chart when every vehicle is drawn as one line. */
export const combinedKey = 0;
export const averageDays = 30;
export const trendFillups = 5;
/** An MPG more than this share away from the vehicle's median is an outlier. */
export const outlierShare = 0.25;
export const topStations = 5;

export type Measure = 'cost' | 'gallons';

export interface PricePoint {
  /** Gallon-weighted price over the 30 days ending that day. */
  average: number;
  /** Gallon-weighted price paid that day. */
  price: number;
  stationIds: number[];
}

export interface PriceRow {
  date: string;
  /** By vehicle id, or under combinedKey when the vehicles are combined. */
  points: Map<number, PricePoint>;
  time: number;
}

export interface MpgPoint {
  date: string;
  fillupId: number;
  isOutlier: boolean;
  mpg: number;
  stationId: number | null;
  time: number;
  /** Miles over gallons for this tank and the four before it. */
  trend: number;
  vehicleId: number;
}

export interface MpgRow {
  /** By vehicle id. */
  points: Map<number, MpgPoint>;
  time: number;
}

export interface Slice {
  isOther: boolean;
  key: string;
  label: string;
  slot: Slot;
  value: number;
}

export interface TimeTicks {
  stepMonths: number;
  ticks: number[];
}

interface Day {
  date: string;
  gallons: number;
  paid: number;
  stationIds: number[];
  time: number;
}

/** A yyyy-MM-dd date as UTC midnight, in milliseconds. */
export function toTime(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function groupBy<T>(items: T[], keyOf: (item: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  return groups;
}

function daysOf(fillups: Fillup[]): Day[] {
  const days: Day[] = [];
  for (const fillup of fillups.toSorted((a, b) => a.date.localeCompare(b.date))) {
    let day = days.at(-1);
    if (day?.date !== fillup.date) {
      day = { date: fillup.date, gallons: 0, paid: 0, stationIds: [], time: toTime(fillup.date) };
      days.push(day);
    }

    day.gallons += fillup.gallons;
    day.paid += fillup.pricePerGallon * fillup.gallons;
    if (fillup.stationId !== null && !day.stationIds.includes(fillup.stationId)) {
      day.stationIds.push(fillup.stationId);
    }
  }

  return days;
}

/**
 * One row per day with a fill-up, oldest first. Prices are weighted by gallons, so a top-up
 * counts for less than a full tank. The 30-day average only looks at the fill-ups passed in.
 */
export function priceRows(fillups: Fillup[], combined: boolean): PriceRow[] {
  const rows = new Map<string, PriceRow>();
  for (const [key, series] of groupBy(fillups, (fillup) => (combined ? combinedKey : fillup.vehicleId))) {
    const days = daysOf(series);
    let start = 0;
    let windowGallons = 0;
    let windowPaid = 0;
    for (const day of days) {
      windowGallons += day.gallons;
      windowPaid += day.paid;
      for (let first = days[start]; first && first.time <= day.time - averageDays * dayMs; first = days[++start]) {
        windowGallons -= first.gallons;
        windowPaid -= first.paid;
      }

      let row = rows.get(day.date);
      if (!row) {
        row = { date: day.date, points: new Map(), time: day.time };
        rows.set(day.date, row);
      }

      row.points.set(key, {
        average: windowPaid / windowGallons,
        price: day.paid / day.gallons,
        stationIds: day.stationIds,
      });
    }
  }

  return [...rows.values()].toSorted((a, b) => a.time - b.time);
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * A point per full fill-up with an MPG, oldest first. The median and the trend come from every
 * fill-up, so a date filter doesn't move them; only the points shown are filtered.
 */
export function mpgPoints(shown: Fillup[], all: Fillup[], tanks: Map<number, Tank>): MpgPoint[] {
  const shownIds = new Set(shown.map((fillup) => fillup.id));
  const points: MpgPoint[] = [];
  const measured = all.filter((fillup) => fillup.mpg !== null && tanks.has(fillup.id));

  for (const series of groupBy(measured, (fillup) => fillup.vehicleId).values()) {
    const sorted = series.toSorted((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer);
    const typical = median(sorted.map((fillup) => fillup.mpg ?? 0));
    sorted.forEach((fillup, index) => {
      const mpg = fillup.mpg ?? 0;
      if (!shownIds.has(fillup.id)) {
        return;
      }

      let gallons = 0;
      let miles = 0;
      for (const recent of sorted.slice(Math.max(0, index - trendFillups + 1), index + 1)) {
        const tank = tanks.get(recent.id);
        gallons += tank?.gallons ?? 0;
        miles += tank?.miles ?? 0;
      }

      points.push({
        date: fillup.date,
        fillupId: fillup.id,
        isOutlier: Math.abs(mpg - typical) > outlierShare * typical,
        mpg,
        stationId: fillup.stationId,
        time: toTime(fillup.date),
        trend: miles / gallons,
        vehicleId: fillup.vehicleId,
      });
    });
  }

  return points.toSorted((a, b) => a.time - b.time || a.vehicleId - b.vehicleId);
}

/** One row per day for the MPG chart; a second fill-up on the same day replaces the first. */
export function mpgRows(points: MpgPoint[]): MpgRow[] {
  const rows: MpgRow[] = [];
  for (const point of points) {
    let row = rows.at(-1);
    if (row?.time !== point.time) {
      row = { points: new Map(), time: point.time };
      rows.push(row);
    }

    row.points.set(point.vehicleId, point);
  }

  return rows;
}

function amountOf(fillup: Fillup, measure: Measure): number {
  return measure === 'cost' ? fillup.totalCost : fillup.gallons;
}

function stationName(station: Station | undefined, id: number): string {
  return station ? (station.nickname ?? station.name) : `Station ${id}`;
}

/**
 * The five stations with the most gallons or dollars, then "Other" for the rest and for fill-ups
 * with no station. When "Other" would hold a single station, that station is shown instead.
 * Stations sharing a name are told apart by address.
 */
export function stationSlices(
  fillups: Fillup[],
  stations: Station[],
  slots: Map<number, number>,
  measure: Measure,
): Slice[] {
  const byId = new Map(stations.map((station) => [station.id, station]));
  const totals = new Map<number, number>();
  let unknown = 0;
  for (const fillup of fillups) {
    if (fillup.stationId === null) {
      unknown += amountOf(fillup, measure);
    } else {
      totals.set(fillup.stationId, (totals.get(fillup.stationId) ?? 0) + amountOf(fillup, measure));
    }
  }

  const ranked = [...totals].toSorted(([idA, a], [idB, b]) => b - a || idA - idB);
  const shown = ranked.length <= topStations + 1 && unknown === 0 ? ranked : ranked.slice(0, topStations);
  const names = shown.map(([id]) => stationName(byId.get(id), id));
  const slices: Slice[] = shown.map(([id, value], index) => {
    const station = byId.get(id);
    const name = names[index] ?? '';
    const isShared = names.filter((other) => other === name).length > 1;
    const place = station?.address ?? station?.city;
    return {
      isOther: false,
      key: `station-${id}`,
      label: isShared && place ? `${name} · ${place}` : name,
      slot: slots.get(id) ?? null,
      value,
    };
  });

  const other = ranked.slice(shown.length).reduce((sum, [, value]) => sum + value, unknown);
  if (other > 0) {
    slices.push({ isOther: true, key: 'other', label: 'Other', slot: null, value: other });
  }

  return slices;
}

/** Fuel cost per vehicle, largest first. */
export function vehicleSlices(fillups: Fillup[], vehicles: Vehicle[], slots: Map<number, Slot>): Slice[] {
  const names = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.name]));
  const totals = new Map<number, number>();
  for (const fillup of fillups) {
    totals.set(fillup.vehicleId, (totals.get(fillup.vehicleId) ?? 0) + fillup.totalCost);
  }

  return [...totals]
    .toSorted(([idA, a], [idB, b]) => b - a || idA - idB)
    .map(([id, value]) => ({
      isOther: false,
      key: `vehicle-${id}`,
      label: names.get(id) ?? `Vehicle ${id}`,
      slot: slots.get(id) ?? null,
      value,
    }));
}

const monthSteps = [1, 2, 3, 6, 12, 24, 60];
const maxTicks = 6;

/** Ticks on the first of a month, spaced so there are at most six between min and max. */
export function timeTicks(min: number, max: number): TimeTicks {
  const start = new Date(min);
  const firstMonth = start.getUTCFullYear() * 12 + start.getUTCMonth() + (start.getUTCDate() === 1 ? 0 : 1);
  const end = new Date(max);
  const lastMonth = end.getUTCFullYear() * 12 + end.getUTCMonth();

  for (const stepMonths of monthSteps) {
    const ticks: number[] = [];
    for (let month = Math.ceil(firstMonth / stepMonths) * stepMonths; month <= lastMonth; month += stepMonths) {
      ticks.push(Date.UTC(Math.floor(month / 12), month % 12, 1));
    }

    if (ticks.length <= maxTicks) {
      return { stepMonths, ticks };
    }
  }

  return { stepMonths: 60, ticks: [] };
}
