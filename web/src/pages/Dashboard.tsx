import { useMemo, useState, type JSX } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { stationSlots, vehicleSlots } from '@/dashboard/colors';
import { FilterBar } from '@/dashboard/FilterBar';
import { filterFillups, localToday, parseFilters, toSearchParams, yearsOf, type Filters } from '@/dashboard/filters';
import { KpiTiles } from '@/dashboard/KpiTiles';
import { kpisOf, tanksByFillup } from '@/dashboard/metrics';
import { MpgChart } from '@/dashboard/MpgChart';
import { PriceChart } from '@/dashboard/PriceChart';
import { StationChart } from '@/dashboard/StationChart';
import { VehicleCostChart } from '@/dashboard/VehicleCostChart';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { useFillups, useStations, useVehicles } from '@/lib/queries';
import { readUnits, saveUnits, type Units } from '@/lib/units';

function countByVehicle(fillups: Fillup[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const fillup of fillups) {
    counts.set(fillup.vehicleId, (counts.get(fillup.vehicleId) ?? 0) + 1);
  }

  return counts;
}

export function Dashboard(): JSX.Element {
  const { user } = useAuth();
  const vehicles = useVehicles();
  const stations = useStations();
  const fillups = useFillups();
  const canImport = user !== null && !user.isAnonymous;

  return (
    <AppPage
      title="Dashboard"
      actions={
        canImport && (
          <Button asChild>
            <Link to="/import">Import CSV</Link>
          </Button>
        )
      }
    >
      {(vehicles.isPending || stations.isPending || fillups.isPending) &&
        !(vehicles.isError || stations.isError || fillups.isError) && (
          <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-lg bg-muted" />
        )}
      {(vehicles.isError || stations.isError || fillups.isError) && (
        <p role="alert" className="text-sm text-destructive">
          Could not reach the API.
        </p>
      )}
      {vehicles.isSuccess && stations.isSuccess && fillups.isSuccess && vehicles.data.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No vehicles yet.{canImport && ' Import a GasBuddy CSV to add your fill-ups.'}
        </p>
      )}
      {vehicles.isSuccess && stations.isSuccess && fillups.isSuccess && vehicles.data.length > 0 && (
        <Garage fillups={fillups.data} stations={stations.data} vehicles={vehicles.data} />
      )}
    </AppPage>
  );
}

interface GarageProps {
  fillups: Fillup[];
  stations: Station[];
  vehicles: Vehicle[];
}

function Garage({ fillups, stations, vehicles }: GarageProps): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const [today] = useState(localToday);
  const [units, setUnits] = useState<Units>(readUnits);
  const tanks = useMemo(() => tanksByFillup(fillups), [fillups]);
  const years = useMemo(() => yearsOf(fillups), [fillups]);
  const vehicleColors = useMemo(() => vehicleSlots(vehicles), [vehicles]);
  const stationColors = useMemo(() => stationSlots(fillups), [fillups]);
  const filters = useMemo<Filters>(() => {
    const parsed = parseFilters(searchParams);
    const known = new Set(vehicles.map((vehicle) => vehicle.id));
    return { ...parsed, vehicleIds: parsed.vehicleIds.filter((id) => known.has(id)) };
  }, [searchParams, vehicles]);
  const shown = useMemo(() => filterFillups(fillups, filters, today), [fillups, filters, today]);
  const shownVehicles =
    filters.vehicleIds.length === 0 ? vehicles : vehicles.filter((vehicle) => filters.vehicleIds.includes(vehicle.id));

  function changeUnits(next: Units): void {
    saveUnits(next);
    setUnits(next);
  }

  return (
    <>
      <FilterBar
        filters={filters}
        onFiltersChange={(next) => setSearchParams(toSearchParams(next), { replace: true })}
        onUnitsChange={changeUnits}
        units={units}
        vehicles={vehicles}
        years={years}
      />
      {shown.length > 0 ? (
        <>
          <KpiTiles kpis={kpisOf(shown, tanks)} units={units} />
          <div className="grid gap-4 lg:grid-cols-2">
            <PriceChart
              fillups={shown}
              slots={vehicleColors}
              stations={stations}
              units={units}
              vehicles={shownVehicles}
            />
            <StationChart fillups={shown} slots={stationColors} stations={stations} units={units} />
            <MpgChart
              all={fillups}
              fillups={shown}
              slots={vehicleColors}
              tanks={tanks}
              units={units}
              vehicles={shownVehicles}
            />
            <VehicleCostChart fillups={shown} slots={vehicleColors} vehicles={shownVehicles} />
          </div>
        </>
      ) : (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p>{fillups.length === 0 ? 'No fill-ups yet.' : 'No fill-ups match these filters.'}</p>
          {fillups.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setSearchParams({}, { replace: true })}>
              Clear filters
            </Button>
          )}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Vehicles</CardTitle>
        </CardHeader>
        <CardContent>
          <VehicleTable vehicles={shownVehicles} counts={countByVehicle(shown)} />
        </CardContent>
      </Card>
    </>
  );
}

interface VehicleTableProps {
  counts: Map<number, number>;
  vehicles: Vehicle[];
}

function VehicleTable({ counts, vehicles }: VehicleTableProps): JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Vehicle</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Fuel</TableHead>
          <TableHead className="text-right">Fill-ups</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {vehicles.map((vehicle) => (
          <TableRow key={vehicle.id}>
            <TableCell className="font-medium">{vehicle.name}</TableCell>
            <TableCell>
              <Badge variant="secondary" className="capitalize">
                {vehicle.type}
              </Badge>
            </TableCell>
            <TableCell>{vehicle.fuelGrade ?? '—'}</TableCell>
            <TableCell className="text-right tabular-nums">{counts.get(vehicle.id) ?? 0}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
