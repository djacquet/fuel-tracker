import { useMemo, useState, type JSX } from 'react';
import { ChartCard } from '@/dashboard/ChartCard';
import { featuredStations, stationSlices, topStations, type Measure } from '@/dashboard/charts';
import { DonutChart, SliceTable } from '@/dashboard/DonutChart';
import { amountFormatter, formatOneDecimal } from '@/dashboard/format';
import { Segmented } from '@/dashboard/Segmented';
import type { Fillup, Station } from '@/lib/api';
import { toVolume, type Units } from '@/lib/units';

interface StationChartProps {
  fillups: Fillup[];
  slots: Map<number, number>;
  stations: Station[];
  units: Units;
}

export function StationChart({ fillups, slots, stations, units }: StationChartProps): JSX.Element {
  const [measure, setMeasure] = useState<Measure>('gallons');
  const slices = useMemo(
    () =>
      stationSlices(fillups, stations, slots, measure).map((slice) =>
        measure === 'gallons' ? { ...slice, value: toVolume(slice.value, units) } : slice,
      ),
    [fillups, measure, slots, stations, units],
  );
  const designated = useMemo(
    () => featuredStations(fillups, stations, (fillup) => fillup.gallons).designated,
    [fillups, stations],
  );
  const volume = units === 'us' ? 'Gallons' : 'Liters';
  const format = measure === 'cost' ? amountFormatter(slices.map((slice) => slice.value)) : formatOneDecimal;
  const by = measure === 'cost' ? 'dollars' : volume.toLowerCase();

  return (
    <ChartCard
      title="Fuel by station"
      description={designated ? `Designated stations by ${by}` : `Top ${topStations} stations by ${by}`}
      controls={
        <Segmented
          label="Station amount"
          name="station-measure"
          onChange={setMeasure}
          options={[
            { label: volume, value: 'gallons' },
            { label: 'Dollars', value: 'cost' },
          ]}
          value={measure}
        />
      }
      chart={<DonutChart format={format} slices={slices} />}
      table={
        <SliceTable format={format} heading="Station" measure={measure === 'cost' ? 'Cost' : volume} slices={slices} />
      }
    />
  );
}
