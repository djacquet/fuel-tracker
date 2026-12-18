import type { Fillup } from '@/lib/api';

export interface Tank {
  gallons: number;
  miles: number;
}

export interface Kpis {
  averageMpg: number | null;
  costPerMile: number | null;
  gallons: number;
  totalCost: number;
}

/**
 * Miles and gallons behind each fill-up's MPG, by fill-up id. Partial fill-ups roll into the next
 * full one, as in MpgCalculator in the API. Needs every fill-up, not a filtered list, because the
 * partials before a full fill-up may fall outside the filter.
 */
export function tanksByFillup(fillups: Fillup[]): Map<number, Tank> {
  const tanks = new Map<number, Tank>();
  const open = new Map<number, { gallons: number; odometer: number }>();

  for (const fillup of fillups.toSorted((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer)) {
    if (fillup.missedPrevious) {
      open.delete(fillup.vehicleId);
    }

    const tank = open.get(fillup.vehicleId);
    if (!fillup.isFull) {
      if (tank) {
        tank.gallons += fillup.gallons;
      }

      continue;
    }

    if (tank && fillup.mpg !== null) {
      tanks.set(fillup.id, { gallons: tank.gallons + fillup.gallons, miles: fillup.odometer - tank.odometer });
    }

    open.set(fillup.vehicleId, { gallons: 0, odometer: fillup.odometer });
  }

  return tanks;
}

/** Cost per mile for each vehicle in these fill-ups, by the KPI tile's rule; null without miles driven. */
export function costPerMileByVehicle(fillups: Fillup[]): Map<number, number | null> {
  const totals = new Map<number, { cost: number; miles: number }>();
  for (const fillup of fillups) {
    const total = totals.get(fillup.vehicleId) ?? { cost: 0, miles: 0 };
    if (fillup.milesDriven !== null) {
      total.cost += fillup.totalCost;
      total.miles += fillup.milesDriven;
    }

    totals.set(fillup.vehicleId, total);
  }

  return new Map([...totals].map(([id, { cost, miles }]) => [id, miles > 0 ? cost / miles : null]));
}

/**
 * Average MPG is total miles over total gallons, not an average of MPG values. Cost per mile
 * counts only fill-ups with miles driven, so a vehicle's first fill-up doesn't skew it.
 */
export function kpisOf(fillups: Fillup[], tanks: Map<number, Tank>): Kpis {
  let gallons = 0;
  let totalCost = 0;
  let tankGallons = 0;
  let tankMiles = 0;
  let costWithMiles = 0;
  let miles = 0;

  for (const fillup of fillups) {
    gallons += fillup.gallons;
    totalCost += fillup.totalCost;

    const tank = tanks.get(fillup.id);
    if (tank) {
      tankGallons += tank.gallons;
      tankMiles += tank.miles;
    }

    if (fillup.milesDriven !== null) {
      costWithMiles += fillup.totalCost;
      miles += fillup.milesDriven;
    }
  }

  return {
    averageMpg: tankGallons > 0 ? tankMiles / tankGallons : null,
    costPerMile: miles > 0 ? costWithMiles / miles : null,
    gallons,
    totalCost,
  };
}
