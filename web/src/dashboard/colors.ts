import type { Fillup, Vehicle } from '@/lib/api';

/** The chart palette has eight hues (--chart-1 to --chart-8 in index.css); past that, series go grey. */
export const seriesSlotCount = 8;

/** A palette slot from 0 to 7, or null for a series past the eighth. */
export type Slot = number | null;

export const otherColor = 'var(--chart-other)';

export function slotColor(slot: Slot): string {
  return slot === null ? 'var(--chart-unranked)' : `var(--chart-${slot + 1})`;
}

/** Each vehicle keeps one color whatever the filters, taken in id order. */
export function vehicleSlots(vehicles: Vehicle[]): Map<number, Slot> {
  return new Map(
    vehicles
      .map((vehicle) => vehicle.id)
      .toSorted((a, b) => a - b)
      .map((id, index) => [id, index < seriesSlotCount ? index : null]),
  );
}

/**
 * Each station keeps one color whatever the filters: the eight stations with the most gallons over
 * every fill-up get the palette, in that order. Pass every fill-up, not a filtered list.
 */
export function stationSlots(fillups: Fillup[]): Map<number, number> {
  const gallons = new Map<number, number>();
  for (const fillup of fillups) {
    if (fillup.stationId !== null) {
      gallons.set(fillup.stationId, (gallons.get(fillup.stationId) ?? 0) + fillup.gallons);
    }
  }

  return new Map(
    [...gallons]
      .toSorted(([idA, a], [idB, b]) => b - a || idA - idB)
      .slice(0, seriesSlotCount)
      .map(([id], index) => [id, index]),
  );
}
