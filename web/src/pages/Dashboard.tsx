import type { JSX } from 'react';
import { Link } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Fillup, Vehicle } from '@/lib/api';
import { useFillups, useVehicles } from '@/lib/queries';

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
      <Card>
        <CardHeader>
          <CardTitle>Vehicles</CardTitle>
        </CardHeader>
        <CardContent>
          {(vehicles.isPending || fillups.isPending) && !(vehicles.isError || fillups.isError) && (
            <div role="status" aria-label="Loading" className="h-20 animate-pulse rounded-lg bg-muted" />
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
            <VehicleTable vehicles={vehicles.data} counts={countByVehicle(fillups.data)} />
          )}
        </CardContent>
      </Card>
    </AppPage>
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
