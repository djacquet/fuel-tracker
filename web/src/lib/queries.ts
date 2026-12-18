import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/auth/useAuth';
import {
  createFillup,
  deleteFillup,
  fetchFillups,
  fetchStations,
  fetchVehicles,
  mergeStation,
  updateFillup,
  updateStation,
  type Fillup,
  type FillupInput,
  type Station,
  type StationChanges,
  type Vehicle,
} from '@/lib/api';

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

export interface SaveFillup {
  /** Null to create a fill-up. */
  id: number | null;
  input: FillupInput;
  /** Used on create only; a fill-up's vehicle is fixed after that. */
  vehicleId: number;
}

export interface MergeStation {
  id: number;
  intoStationId: number;
}

export interface UpdateStation {
  changes: StationChanges;
  id: number;
}

/** After any write, the fill-up and station lists are fetched again rather than patched. */
function useRefetchLists(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [fillupsKey] }),
      queryClient.invalidateQueries({ queryKey: [stationsKey] }),
    ]);
  };
}

export function useSaveFillup(): UseMutationResult<Fillup, Error, SaveFillup> {
  const refetch = useRefetchLists();
  return useMutation({
    mutationFn: ({ id, input, vehicleId }: SaveFillup) =>
      id === null ? createFillup(vehicleId, input) : updateFillup(id, input),
    onSuccess: refetch,
  });
}

export function useDeleteFillup(): UseMutationResult<void, Error, number> {
  const refetch = useRefetchLists();
  return useMutation({ mutationFn: deleteFillup, onSuccess: refetch });
}

export function useUpdateStation(): UseMutationResult<Station, Error, UpdateStation> {
  const refetch = useRefetchLists();
  return useMutation({ mutationFn: ({ changes, id }: UpdateStation) => updateStation(id, changes), onSuccess: refetch });
}

export function useMergeStation(): UseMutationResult<Station, Error, MergeStation> {
  const refetch = useRefetchLists();
  return useMutation({
    mutationFn: ({ id, intoStationId }: MergeStation) => mergeStation(id, intoStationId),
    onSuccess: refetch,
  });
}
