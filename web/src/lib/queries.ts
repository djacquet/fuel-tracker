import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/auth/useAuth';
import { fetchFillups, fetchVehicles, type Fillup, type Vehicle } from '@/lib/api';

export const vehiclesKey = 'vehicles';
export const fillupsKey = 'fillups';

export function useVehicles(): UseQueryResult<Vehicle[]> {
  const { user } = useAuth();
  return useQuery({ queryKey: [vehiclesKey, user?.uid], queryFn: fetchVehicles });
}

export function useFillups(): UseQueryResult<Fillup[]> {
  const { user } = useAuth();
  return useQuery({ queryKey: [fillupsKey, user?.uid], queryFn: fetchFillups });
}
