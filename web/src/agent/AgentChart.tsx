import { useMemo, useState, type JSX } from 'react';
import type { ChartSpec } from '@/agent/askAgent';
import { fillupsForSpec } from '@/agent/chartSpec';
import { stationSlots, vehicleSlots } from '@/dashboard/colors';
import { tanksByFillup } from '@/dashboard/metrics';
import { MonthlySpendChart } from '@/dashboard/MonthlySpendChart';
import { MpgChart } from '@/dashboard/MpgChart';
import { PriceChart } from '@/dashboard/PriceChart';
import { PriceVsMpgChart } from '@/dashboard/PriceVsMpgChart';
import { StationChart } from '@/dashboard/StationChart';
import { StationPriceChart } from '@/dashboard/StationPriceChart';
import { VehicleCostChart } from '@/dashboard/VehicleCostChart';
import { VehicleCostPerMile } from '@/dashboard/VehicleCostPerMile';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { useFillups, useStations, useVehicles } from '@/lib/queries';
import { readUnits, type Units } from '@/lib/units';

/**
 * Draws the dashboard chart a spec names over the fill-ups the browser already has, so its numbers match the
 * dashboard. The spec carries no data, only which chart and which fill-ups.
 */
export function AgentChart({ spec }: { spec: ChartSpec }): JSX.Element {
  const vehicles = useVehicles();
  const stations = useStations();
  const fillups = useFillups();
  const [units] = useState<Units>(readUnits);

  if (vehicles.isError || stations.isError || fillups.isError) {
    return <p className="text-sm text-destructive">Could not load the data for this chart.</p>;
  }

  if (!vehicles.isSuccess || !stations.isSuccess || !fillups.isSuccess) {
    return <div role="status" aria-label="Loading chart" className="h-40 animate-pulse rounded-lg bg-muted" />;
  }

  return (
    <figure className="grid gap-2">
      <figcaption className="text-xs font-medium text-muted-foreground">{spec.title}</figcaption>
      <SpecChart fillups={fillups.data} spec={spec} stations={stations.data} units={units} vehicles={vehicles.data} />
    </figure>
  );
}

interface SpecChartProps {
  fillups: Fillup[];
  spec: ChartSpec;
  stations: Station[];
  units: Units;
  vehicles: Vehicle[];
}

function SpecChart({ fillups, spec, stations, units, vehicles }: SpecChartProps): JSX.Element {
  const tanks = useMemo(() => tanksByFillup(fillups), [fillups]);
  const vehicleColors = useMemo(() => vehicleSlots(vehicles), [vehicles]);
  const stationColors = useMemo(() => stationSlots(fillups), [fillups]);
  const shown = useMemo(() => fillupsForSpec(fillups, spec.filters), [fillups, spec.filters]);
  const vehicleIds = spec.filters.vehicleIds;
  const shownVehicles = vehicleIds ? vehicles.filter((vehicle) => vehicleIds.includes(vehicle.id)) : vehicles;

  if (shown.length === 0) {
    return <p className="text-sm text-muted-foreground">No fill-ups match this chart.</p>;
  }

  switch (spec.kind) {
    case 'price':
      return <PriceChart fillups={shown} slots={vehicleColors} stations={stations} units={units} vehicles={shownVehicles} />;
    case 'mpg':
      return (
        <MpgChart
          all={fillups}
          fillups={shown}
          slots={vehicleColors}
          tanks={tanks}
          units={units}
          vehicles={shownVehicles}
        />
      );
    case 'monthlySpend':
      return <MonthlySpendChart fillups={shown} slots={vehicleColors} vehicles={shownVehicles} />;
    case 'stationShare':
      return <StationChart fillups={shown} slots={stationColors} stations={stations} units={units} />;
    case 'vehicleCost':
      return <VehicleCostChart fillups={shown} slots={vehicleColors} vehicles={shownVehicles} />;
    case 'stationPrice':
      return <StationPriceChart fillups={shown} slots={stationColors} stations={stations} units={units} />;
    case 'costPerMile':
      return <VehicleCostPerMile fillups={shown} slots={vehicleColors} units={units} vehicles={shownVehicles} />;
    case 'priceVsMpg':
      return (
        <PriceVsMpgChart
          all={fillups}
          fillups={shown}
          slots={vehicleColors}
          tanks={tanks}
          units={units}
          vehicles={shownVehicles}
        />
      );
  }
}
