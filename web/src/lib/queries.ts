import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/auth/useAuth';
import { fetchFillups, fetchStations, fetchVehicles, type Fillup, type Station, type Vehicle } from '@/lib/api';

export const vehiclesKey = 'vehicles';
export const stationsKey = 'stations';
export const fillupsKey = 'fillups';

export function useVehicles(): UseQueryResult<Vehicle[]> {
  const { user } = useAuth();
  return useQuery({ queryKey: [vehiclesKey, user?.uid], queryFn: fetchVehicles });
}

export function useStations(): UseQueryResult<Station[]> {
  const { user } = useAuth();
  return useQuery({ queryKey: [stationsKey, user?.uid], queryFn: fetchStations });
}

export function useFillups(): UseQueryResult<Fillup[]> {
  const { user } = useAuth();
  return useQuery({ queryKey: [fillupsKey, user?.uid], queryFn: fetchFillups });
}
