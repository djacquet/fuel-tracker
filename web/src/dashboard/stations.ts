import type { Fillup } from '@/lib/api';

export interface StationStats {
  /** Gallon-weighted price per gallon. */
  averagePrice: number;
  fillups: number;
  gallons: number;
  /** yyyy-MM-dd. */
  lastVisit: string;
}

/** Visits, gallons, average price and last visit per station id; a station with no fill-ups is left out. */
export function stationStats(fillups: Fillup[]): Map<number, StationStats> {
  const totals = new Map<number, { fillups: number; gallons: number; lastVisit: string; paid: number }>();
  for (const fillup of fillups) {
    if (fillup.stationId === null) {
      continue;
    }

    const total = totals.get(fillup.stationId) ?? { fillups: 0, gallons: 0, lastVisit: fillup.date, paid: 0 };
    total.fillups += 1;
    total.gallons += fillup.gallons;
    total.paid += fillup.pricePerGallon * fillup.gallons;
    if (fillup.date > total.lastVisit) {
      total.lastVisit = fillup.date;
    }

    totals.set(fillup.stationId, total);
  }

  return new Map(
    [...totals].map(([id, total]) => [
      id,
      {
        averagePrice: total.paid / total.gallons,
        fillups: total.fillups,
        gallons: total.gallons,
        lastVisit: total.lastVisit,
      },
    ]),
  );
}
