import { stationName } from '@/dashboard/charts';
import type { Fillup, Station, Vehicle } from '@/lib/api';

export interface FillupRow {
  fillup: Fillup;
  /** Display name, or '' with no station. */
  station: string;
  vehicle: string;
}

/** Fill-ups with their vehicle and station names, newest first. */
export function fillupRows(fillups: Fillup[], stations: Station[], vehicles: Vehicle[]): FillupRow[] {
  const stationsById = new Map(stations.map((station) => [station.id, station]));
  const vehicleNames = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.name]));
  return fillups
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.odometer - a.odometer)
    .map((fillup) => ({
      fillup,
      station: fillup.stationId === null ? '' : stationName(stationsById.get(fillup.stationId), fillup.stationId),
      vehicle: vehicleNames.get(fillup.vehicleId) ?? `Vehicle ${fillup.vehicleId}`,
    }));
}

/** Rows whose station or notes contain the text, ignoring case; flagged only keeps MPG mismatches. */
export function searchRows(rows: FillupRow[], text: string, flaggedOnly: boolean): FillupRow[] {
  const needle = text.trim().toLocaleLowerCase();
  return rows.filter(
    (row) =>
      (!flaggedOnly || row.fillup.mpgMismatch) &&
      (needle === '' ||
        row.station.toLocaleLowerCase().includes(needle) ||
        (row.fillup.notes ?? '').toLocaleLowerCase().includes(needle)),
  );
}
