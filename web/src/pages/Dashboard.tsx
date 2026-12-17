import { useMemo, useState, type JSX } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FilterBar } from '@/dashboard/FilterBar';
import { filterFillups, localToday, parseFilters, toSearchParams, yearsOf, type Filters } from '@/dashboard/filters';
import { KpiTiles } from '@/dashboard/KpiTiles';
import { kpisOf, tanksByFillup } from '@/dashboard/metrics';
import type { Fillup, Vehicle } from '@/lib/api';
import { useFillups, useVehicles } from '@/lib/queries';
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
      {(vehicles.isPending || fillups.isPending) && !(vehicles.isError || fillups.isError) && (
        <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-lg bg-muted" />
      )}
      {(vehicles.isError || fillups.isError) && (
        <p role="alert" className="text-sm text-destructive">
          Could not reach the API.
        </p>
      )}
      {vehicles.isSuccess && fillups.isSuccess && vehicles.data.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No vehicles yet.{canImport && ' Import a GasBuddy CSV to add your fill-ups.'}
        </p>
      )}
      {vehicles.isSuccess && fillups.isSuccess && vehicles.data.length > 0 && (
        <Garage fillups={fillups.data} vehicles={vehicles.data} />
      )}
    </AppPage>
  );
}

interface GarageProps {
  fillups: Fillup[];
  vehicles: Vehicle[];
}

function Garage({ fillups, vehicles }: GarageProps): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const [today] = useState(localToday);
  const [units, setUnits] = useState<Units>(readUnits);
  const tanks = useMemo(() => tanksByFillup(fillups), [fillups]);
  const years = useMemo(() => yearsOf(fillups), [fillups]);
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
        <KpiTiles kpis={kpisOf(shown, tanks)} units={units} />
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
