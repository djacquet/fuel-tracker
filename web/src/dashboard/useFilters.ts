import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { parseFilters, toSearchParams, type Filters } from '@/dashboard/filters';
import type { Vehicle } from '@/lib/api';

export interface UrlFilters {
  clear: () => void;
  filters: Filters;
  setFilters: (filters: Filters) => void;
}

/** The filters in the page's query string; vehicle ids not in the garage are dropped. */
export function useFilters(vehicles: Vehicle[]): UrlFilters {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo<Filters>(() => {
    const parsed = parseFilters(searchParams);
    const known = new Set(vehicles.map((vehicle) => vehicle.id));
    return { ...parsed, vehicleIds: parsed.vehicleIds.filter((id) => known.has(id)) };
  }, [searchParams, vehicles]);

  return {
    clear: () => setSearchParams({}, { replace: true }),
    filters,
    setFilters: (next) => setSearchParams(toSearchParams(next), { replace: true }),
  };
}
