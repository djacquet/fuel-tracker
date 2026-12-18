import { useMemo, useState, type JSX } from 'react';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Card, CardContent } from '@/components/ui/card';
import { FilterBar } from '@/dashboard/FilterBar';
import { filterFillups, localToday, yearsOf } from '@/dashboard/filters';
import { useFilters } from '@/dashboard/useFilters';
import { FillupTable } from '@/fillups/FillupTable';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { useFillups, useStations, useVehicles } from '@/lib/queries';
import { useUnits } from '@/lib/useUnits';

export function Fillups(): JSX.Element {
  const vehicles = useVehicles();
  const stations = useStations();
  const fillups = useFillups();
  const isError = vehicles.isError || stations.isError || fillups.isError;

  return (
    <AppPage title="Fill-ups" wide>
      {(vehicles.isPending || stations.isPending || fillups.isPending) && !isError && (
        <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-lg bg-muted" />
      )}
      {isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not reach the API.
        </p>
      )}
      {vehicles.isSuccess && stations.isSuccess && fillups.isSuccess && (
        <FillupList fillups={fillups.data} stations={stations.data} vehicles={vehicles.data} />
      )}
    </AppPage>
  );
}

interface FillupListProps {
  fillups: Fillup[];
  stations: Station[];
  vehicles: Vehicle[];
}

function FillupList({ fillups, stations, vehicles }: FillupListProps): JSX.Element {
  const { user } = useAuth();
  const [today] = useState(localToday);
  const [units, setUnits] = useUnits();
  const { filters, setFilters } = useFilters(vehicles);
  const years = useMemo(() => yearsOf(fillups), [fillups]);
  const shown = useMemo(() => filterFillups(fillups, filters, today), [fillups, filters, today]);
  const canEdit = user !== null && !user.isAnonymous;

  if (vehicles.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No vehicles yet.{canEdit && ' Import a GasBuddy CSV to add your vehicles and fill-ups.'}
      </p>
    );
  }

  return (
    <>
      <FilterBar
        filters={filters}
        onFiltersChange={setFilters}
        onUnitsChange={setUnits}
        units={units}
        vehicles={vehicles}
        years={years}
      />
      <Card>
        <CardContent>
          <FillupTable
            canEdit={canEdit}
            fillups={shown}
            onlyVehicle={null}
            stations={stations}
            units={units}
            vehicles={vehicles}
          />
        </CardContent>
      </Card>
    </>
  );
}
