import { useMemo, type JSX } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LegendMark } from '@/dashboard/ChartCard';
import { slotColor, type Slot } from '@/dashboard/colors';
import { formatCostPerDistance } from '@/dashboard/format';
import { costPerMileByVehicle } from '@/dashboard/metrics';
import type { Fillup, Vehicle } from '@/lib/api';
import { toCostPerDistance, type Units } from '@/lib/units';

interface VehicleCostPerMileProps {
  fillups: Fillup[];
  slots: Map<number, Slot>;
  units: Units;
  /** The vehicles the filters leave in, in display order. */
  vehicles: Vehicle[];
}

/** One tile per vehicle, by the same rule as the cost per mile KPI tile. */
export function VehicleCostPerMile({ fillups, slots, units, vehicles }: VehicleCostPerMileProps): JSX.Element {
  const costs = useMemo(() => costPerMileByVehicle(fillups), [fillups]);
  const title = units === 'us' ? 'Cost per mile by vehicle' : 'Cost per km by vehicle';

  return (
    <Card role="region" aria-label={title}>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        <CardDescription>Fuel cost over the miles driven between fill-ups</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 sm:grid-cols-2">
          {vehicles.map((vehicle) => {
            const cost = costs.get(vehicle.id) ?? null;
            return (
              <div key={vehicle.id} className="rounded-lg border p-3">
                <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <LegendMark color={slotColor(slots.get(vehicle.id) ?? null)} mark="dot" />
                  <span className="truncate" title={vehicle.name}>
                    {vehicle.name}
                  </span>
                </dt>
                <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
                  {cost === null ? (
                    <>
                      <span aria-hidden>—</span>
                      <span className="sr-only">Not enough data</span>
                    </>
                  ) : (
                    formatCostPerDistance(toCostPerDistance(cost, units))
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </CardContent>
    </Card>
  );
}
