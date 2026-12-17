import { z } from 'zod';

const storageKey = 'units';

const unitsSchema = z.enum(['metric', 'us']);

export type Units = z.infer<typeof unitsSchema>;

export const kilometersPerMile = 1.609344;
/** Matches GasBuddy.LitersPerGallon in the API. */
export const litersPerGallon = 3.785411784;

export function readUnits(): Units {
  try {
    return unitsSchema.catch('us').parse(localStorage.getItem(storageKey));
  } catch {
    return 'us';
  }
}

export function saveUnits(units: Units): void {
  try {
    localStorage.setItem(storageKey, units);
  } catch {
    // Storage can be blocked; the choice then lasts until the page reloads.
  }
}

/** Gallons, or liters in metric. */
export function toVolume(gallons: number, units: Units): number {
  return units === 'us' ? gallons : gallons * litersPerGallon;
}

/** Price per gallon, or per liter in metric. */
export function toPricePerVolume(pricePerGallon: number, units: Units): number {
  return units === 'us' ? pricePerGallon : pricePerGallon / litersPerGallon;
}

/** MPG, or L/100 km in metric, where lower is better. */
export function toEconomy(mpg: number, units: Units): number {
  return units === 'us' ? mpg : (100 * litersPerGallon) / (mpg * kilometersPerMile);
}

/** Cost per mile, or per kilometer in metric. */
export function toCostPerDistance(costPerMile: number, units: Units): number {
  return units === 'us' ? costPerMile : costPerMile / kilometersPerMile;
}
