import type { JSX } from 'react';
import type { Slot } from '@/dashboard/colors';
import { KpiTiles } from '@/dashboard/KpiTiles';
import { kpisOf, type Tank } from '@/dashboard/metrics';
import { MonthlySpendChart } from '@/dashboard/MonthlySpendChart';
import { MpgChart } from '@/dashboard/MpgChart';
import { PriceChart } from '@/dashboard/PriceChart';
import { StationChart } from '@/dashboard/StationChart';
import { StationPriceChart } from '@/dashboard/StationPriceChart';
import { VehicleCostChart } from '@/dashboard/VehicleCostChart';
import { VehicleCostPerMile } from '@/dashboard/VehicleCostPerMile';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import type { Units } from '@/lib/units';

interface OverviewProps {
  /** Every fill-up, for MPG medians and trends that a filter shouldn't move. */
  all: Fillup[];
  /** Compare vehicles: the cost by vehicle donut and cost per mile tiles. */
  byVehicle: boolean;
  /** The fill-ups the filters leave in. */
  shown: Fillup[];
  stationColors: Map<number, number>;
  stations: Station[];
  tanks: Map<number, Tank>;
  units: Units;
  vehicleColors: Map<number, Slot>;
  /** The vehicles the filters leave in, in display order. */
  vehicles: Vehicle[];
}

/** The KPI tiles and charts for the fill-ups shown. */
export function Overview({
  all,
  byVehicle,
  shown,
  stationColors,
  stations,
  tanks,
  units,
  vehicleColors,
  vehicles,
}: OverviewProps): JSX.Element {
  return (
    <>
      <KpiTiles kpis={kpisOf(shown, tanks)} units={units} />
      <div className="grid gap-4 lg:grid-cols-2">
        <PriceChart fillups={shown} slots={vehicleColors} stations={stations} units={units} vehicles={vehicles} />
        <StationChart fillups={shown} slots={stationColors} stations={stations} units={units} />
        <MpgChart all={all} fillups={shown} slots={vehicleColors} tanks={tanks} units={units} vehicles={vehicles} />
        {byVehicle && <VehicleCostChart fillups={shown} slots={vehicleColors} vehicles={vehicles} />}
        <StationPriceChart fillups={shown} slots={stationColors} stations={stations} units={units} />
        {byVehicle && <VehicleCostPerMile fillups={shown} slots={vehicleColors} units={units} vehicles={vehicles} />}
        <div className="lg:col-span-2">
          <MonthlySpendChart fillups={shown} slots={vehicleColors} vehicles={vehicles} />
        </div>
      </div>
    </>
  );
}
