import { useMemo, type JSX } from 'react';
import { ChartCard } from '@/dashboard/ChartCard';
import { vehicleSlices } from '@/dashboard/charts';
import type { Slot } from '@/dashboard/colors';
import { DonutChart, SliceTable } from '@/dashboard/DonutChart';
import { amountFormatter, formatAmount } from '@/dashboard/format';
import type { Fillup, Vehicle } from '@/lib/api';

interface VehicleCostChartProps {
  fillups: Fillup[];
  slots: Map<number, Slot>;
  vehicles: Vehicle[];
}

export function VehicleCostChart({ fillups, slots, vehicles }: VehicleCostChartProps): JSX.Element {
  const slices = useMemo(() => vehicleSlices(fillups, vehicles, slots), [fillups, slots, vehicles]);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const format = amountFormatter(slices.map((slice) => slice.value));

  return (
    <ChartCard
      title="Fuel cost by vehicle"
      description="Total paid for fuel in this range"
      chart={
        <DonutChart
          format={format}
          slices={slices}
          center={
            <>
              <span className="text-lg font-semibold">{formatAmount(total)}</span>
              <span className="text-xs text-muted-foreground">Total</span>
            </>
          }
        />
      }
      table={<SliceTable format={format} heading="Vehicle" measure="Cost" slices={slices} />}
    />
  );
}
