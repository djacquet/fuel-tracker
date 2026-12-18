import { useMemo, useState, type JSX } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { stationSlots, vehicleSlots } from '@/dashboard/colors';
import { FilterBar } from '@/dashboard/FilterBar';
import { filterFillups, localToday, yearsOf } from '@/dashboard/filters';
import { tanksByFillup } from '@/dashboard/metrics';
import { Overview } from '@/dashboard/Overview';
import { useFilters } from '@/dashboard/useFilters';
import { FillupTable } from '@/fillups/FillupTable';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { useFillups, useStations, useVehicles } from '@/lib/queries';
import { useUnits } from '@/lib/useUnits';

export function VehicleDetail(): JSX.Element {
  const { id } = useParams();
  const vehicles = useVehicles();
  const stations = useStations();
  const fillups = useFillups();
  const isError = vehicles.isError || stations.isError || fillups.isError;
  const vehicle = vehicles.data?.find((candidate) => String(candidate.id) === id);

  return (
    <AppPage title={vehicle?.name ?? 'Vehicle'}>
      {(vehicles.isPending || stations.isPending || fillups.isPending) && !isError && (
        <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-lg bg-muted" />
      )}
      {isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not reach the API.
        </p>
      )}
      {vehicles.isSuccess && stations.isSuccess && fillups.isSuccess && !vehicle && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p>Vehicle not found.</p>
          <Button asChild size="sm" variant="outline">
            <Link to="/dashboard">Back to the dashboard</Link>
          </Button>
        </div>
      )}
      {vehicles.isSuccess && stations.isSuccess && fillups.isSuccess && vehicle && (
        <VehicleGarage fillups={fillups.data} stations={stations.data} vehicle={vehicle} vehicles={vehicles.data} />
      )}
    </AppPage>
  );
}

/** The vehicle page filters by date only; its vehicle is fixed. */
const noVehicles: Vehicle[] = [];

interface VehicleGarageProps {
  fillups: Fillup[];
  stations: Station[];
  vehicle: Vehicle;
  /** Every vehicle, so this one keeps its dashboard color. */
  vehicles: Vehicle[];
}

function VehicleGarage({ fillups, stations, vehicle, vehicles }: VehicleGarageProps): JSX.Element {
  const { user } = useAuth();
  const [today] = useState(localToday);
  const [units, setUnits] = useUnits();
  const { clear, filters, setFilters } = useFilters(noVehicles);
  const own = useMemo(() => fillups.filter((fillup) => fillup.vehicleId === vehicle.id), [fillups, vehicle.id]);
  const tanks = useMemo(() => tanksByFillup(own), [own]);
  const years = useMemo(() => yearsOf(own), [own]);
  const vehicleColors = useMemo(() => vehicleSlots(vehicles), [vehicles]);
  const stationColors = useMemo(() => stationSlots(fillups), [fillups]);
  const shown = useMemo(() => filterFillups(own, filters, today), [own, filters, today]);
  const canEdit = user !== null && !user.isAnonymous;
  const details = [vehicle.year, vehicle.make, vehicle.model].filter((part) => part !== null).join(' ');

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="secondary" className="capitalize">
          {vehicle.type}
        </Badge>
        {details && details !== vehicle.name && <span>{details}</span>}
        {vehicle.fuelGrade && <span>· {vehicle.fuelGrade}</span>}
      </div>
      <FilterBar
        filters={filters}
        onFiltersChange={(next) => setFilters({ ...next, vehicleIds: [] })}
        onUnitsChange={setUnits}
        units={units}
        vehicles={[vehicle]}
        years={years}
      />
      {shown.length > 0 ? (
        <Overview
          all={own}
          byVehicle={false}
          shown={shown}
          stationColors={stationColors}
          stations={stations}
          tanks={tanks}
          units={units}
          vehicleColors={vehicleColors}
          vehicles={[vehicle]}
        />
      ) : (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p>{own.length === 0 ? 'No fill-ups yet.' : 'No fill-ups match these filters.'}</p>
          {own.length > 0 && (
            <Button size="sm" variant="outline" onClick={clear}>
              Clear filters
            </Button>
          )}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Fill-ups</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FillupTable
            canEdit={canEdit}
            fillups={shown}
            onlyVehicle={vehicle}
            stations={stations}
            units={units}
            vehicles={vehicles}
          />
        </CardContent>
      </Card>
    </>
  );
}
