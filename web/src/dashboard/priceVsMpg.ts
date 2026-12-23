import type { Tank } from '@/dashboard/metrics';
import type { Fillup } from '@/lib/api';

export interface PriceMpgPoint {
  date: string;
  fillupId: number;
  mpg: number;
  /** Price per gallon at the full fill-up that started the tank: the fuel this MPG burned. */
  price: number;
  vehicleId: number;
}

/**
 * One point per tank among the shown fill-ups. A tank's MPG is recorded at the fill-up that ends it, but the
 * fuel it burned was bought at the full fill-up before, so that is the price it pairs with. Pass every
 * fill-up as `all`, since the fill-up before may fall outside the filter.
 */
export function priceVsMpgPoints(shown: Fillup[], all: Fillup[], tanks: Map<number, Tank>): PriceMpgPoint[] {
  const startPrices = new Map<number, number>();
  const lastFullPrice = new Map<number, number>();
  for (const fillup of all.toSorted((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer)) {
    if (fillup.missedPrevious) {
      lastFullPrice.delete(fillup.vehicleId);
    }

    if (!fillup.isFull) {
      continue;
    }

    const price = lastFullPrice.get(fillup.vehicleId);
    if (price !== undefined) {
      startPrices.set(fillup.id, price);
    }

    lastFullPrice.set(fillup.vehicleId, fillup.pricePerGallon);
  }

  return shown
    .flatMap((fillup) => {
      const tank = tanks.get(fillup.id);
      const price = startPrices.get(fillup.id);
      return tank && tank.gallons > 0 && price !== undefined
        ? [{ date: fillup.date, fillupId: fillup.id, mpg: tank.miles / tank.gallons, price, vehicleId: fillup.vehicleId }]
        : [];
    })
    .toSorted((a, b) => a.date.localeCompare(b.date));
}
