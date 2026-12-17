import { useMemo, useState, type JSX } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChartCard, ChartLegend, LegendMark } from '@/dashboard/ChartCard';
import { combinedKey, priceRows, timeTicks, type PricePoint, type PriceRow } from '@/dashboard/charts';
import { slotColor, type Slot } from '@/dashboard/colors';
import { formatDate, formatDollars, formatTick } from '@/dashboard/format';
import { Segmented } from '@/dashboard/Segmented';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { toPricePerVolume, type Units } from '@/lib/units';

const combinedColor = 'var(--primary)';
const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 };

type Grouping = 'combined' | 'vehicle';
type Shown = 'average' | 'price';

interface Series {
  color: string;
  key: number;
  label: string;
}

interface PriceChartProps {
  fillups: Fillup[];
  slots: Map<number, Slot>;
  stations: Station[];
  units: Units;
  /** The vehicles the filters leave in, in display order. */
  vehicles: Vehicle[];
}

export function PriceChart({ fillups, slots, stations, units, vehicles }: PriceChartProps): JSX.Element {
  const [grouping, setGrouping] = useState<Grouping>('vehicle');
  const [shown, setShown] = useState<Shown>('price');
  const withFillups = vehicles.filter((vehicle) => fillups.some((fillup) => fillup.vehicleId === vehicle.id));
  const isCombined = grouping === 'combined' || withFillups.length < 2;
  const rows = useMemo(() => priceRows(fillups, isCombined), [fillups, isCombined]);
  const stationNames = useMemo(
    () => new Map(stations.map((station) => [station.id, station.nickname ?? station.name])),
    [stations],
  );
  const only = withFillups.length === 1 ? withFillups[0] : undefined;
  const series: Series[] = isCombined
    ? [
        {
          color: only ? slotColor(slots.get(only.id) ?? null) : combinedColor,
          key: combinedKey,
          label: only ? only.name : 'All vehicles',
        },
      ]
    : withFillups.map((vehicle) => ({
        color: slotColor(slots.get(vehicle.id) ?? null),
        key: vehicle.id,
        label: vehicle.name,
      }));
  const unit = units === 'us' ? 'gallon' : 'liter';

  function valueOf(point: PricePoint | undefined): number | undefined {
    return point && toPricePerVolume(shown === 'average' ? point.average : point.price, units);
  }

  function stationsOf(point: PricePoint): string {
    return point.stationIds.map((id) => stationNames.get(id) ?? `Station ${id}`).join(', ');
  }

  return (
    <ChartCard
      title="Price over time"
      description={`Price per ${unit}${shown === 'average' ? ', 30-day average' : ''}`}
      controls={
        <>
          {withFillups.length > 1 && (
            <Segmented
              label="Price lines"
              name="price-grouping"
              onChange={setGrouping}
              options={[
                { label: 'By vehicle', value: 'vehicle' },
                { label: 'Combined', value: 'combined' },
              ]}
              value={grouping}
            />
          )}
          <Segmented
            label="Price shown"
            name="price-shown"
            onChange={setShown}
            options={[
              { label: 'Paid', value: 'price' },
              { label: '30-day avg', value: 'average' },
            ]}
            value={shown}
          />
        </>
      }
      chart={
        <>
          <PricePlot rows={rows} series={series} stationsOf={stationsOf} valueOf={valueOf} />
          {series.length > 1 && (
            <ChartLegend items={series.map((item) => ({ ...item, key: String(item.key), mark: 'line' }))} />
          )}
        </>
      }
      table={<PriceTable rows={rows} series={series} stationsOf={stationsOf} units={units} unit={unit} />}
    />
  );
}

interface PlotProps {
  rows: PriceRow[];
  series: Series[];
  stationsOf: (point: PricePoint) => string;
  valueOf: (point: PricePoint | undefined) => number | undefined;
}

function PricePlot({ rows, series, stationsOf, valueOf }: PlotProps): JSX.Element {
  const byTime = new Map(rows.map((row) => [row.time, row]));
  const min = rows[0]?.time ?? 0;
  const max = rows.at(-1)?.time ?? 0;
  const { stepMonths, ticks } = timeTicks(min, max);

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={rows} margin={{ bottom: 0, left: 0, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey={(row: PriceRow) => row.time}
          type="number"
          scale="time"
          domain={min === max ? [min - 15 * 86_400_000, max + 15 * 86_400_000] : [min, max]}
          ticks={ticks.length > 1 ? ticks : undefined}
          tickFormatter={(time: number) => formatTick(time, stepMonths)}
          tick={axisTick}
          tickLine={false}
          axisLine={{ stroke: 'var(--input)' }}
        />
        <YAxis
          domain={['auto', 'auto']}
          tickFormatter={(value: number) => formatDollars(value)}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={56}
        />
        <Tooltip
          cursor={{ stroke: 'var(--input)' }}
          isAnimationActive={false}
          content={({ active, label }) => {
            const row = active ? byTime.get(Number(label)) : undefined;
            return row ? <PriceTooltip row={row} series={series} stationsOf={stationsOf} valueOf={valueOf} /> : null;
          }}
        />
        {series.map((item) => (
          <Line
            key={item.key}
            name={item.label}
            dataKey={(row: PriceRow) => valueOf(row.points.get(item.key))}
            stroke={item.color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            dot={false}
            activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }}
            connectNulls
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

interface TooltipProps extends Omit<PlotProps, 'rows'> {
  row: PriceRow;
}

function PriceTooltip({ row, series, stationsOf, valueOf }: TooltipProps): JSX.Element {
  return (
    <div className="grid gap-1.5 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <p className="text-muted-foreground">{formatDate(row.time)}</p>
      {series.map((item) => {
        const point = row.points.get(item.key);
        const value = valueOf(point);
        return (
          point &&
          value !== undefined && (
            <div key={item.key} className="flex items-start gap-1.5">
              <span className="mt-0.5">
                <LegendMark color={item.color} mark="line" />
              </span>
              <div>
                <p>
                  <span className="font-semibold">{formatDollars(value)}</span>{' '}
                  <span className="text-muted-foreground">{item.label}</span>
                </p>
                {point.stationIds.length > 0 && <p className="text-muted-foreground">{stationsOf(point)}</p>}
              </div>
            </div>
          )
        );
      })}
    </div>
  );
}

interface TableProps {
  rows: PriceRow[];
  series: Series[];
  stationsOf: (point: PricePoint) => string;
  unit: string;
  units: Units;
}

function PriceTable({ rows, series, stationsOf, unit, units }: TableProps): JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Vehicle</TableHead>
          <TableHead>Station</TableHead>
          <TableHead className="text-right">Per {unit}</TableHead>
          <TableHead className="text-right">30-day avg</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.toReversed().flatMap((row) =>
          series.flatMap((item) => {
            const point = row.points.get(item.key);
            return point
              ? [
                  <TableRow key={`${row.date}-${item.key}`}>
                    <TableCell>{formatDate(row.time)}</TableCell>
                    <TableCell>{item.label}</TableCell>
                    <TableCell>{stationsOf(point) || '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDollars(toPricePerVolume(point.price, units))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDollars(toPricePerVolume(point.average, units))}
                    </TableCell>
                  </TableRow>,
                ]
              : [];
          }),
        )}
      </TableBody>
    </Table>
  );
}
