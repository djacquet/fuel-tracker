import type { ChartFilters } from '@/agent/askAgent';
import type { Fillup } from '@/lib/api';

/** The fill-ups a chart spec covers, by the same rules as the agent's tools; a missing filter leaves all in. */
export function fillupsForSpec(fillups: Fillup[], filters: ChartFilters): Fillup[] {
  const fuelType = filters.fuelType?.toLowerCase();
  return fillups.filter(
    (fillup) =>
      (!filters.vehicleIds || filters.vehicleIds.includes(fillup.vehicleId)) &&
      (!filters.stationIds || (fillup.stationId !== null && filters.stationIds.includes(fillup.stationId))) &&
      (!filters.from || fillup.date >= filters.from) &&
      (!filters.to || fillup.date <= filters.to) &&
      (!fuelType || fillup.fuelType?.toLowerCase() === fuelType),
  );
}
