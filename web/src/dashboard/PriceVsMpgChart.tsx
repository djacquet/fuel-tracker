import { useMemo, type JSX } from 'react';
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChartCard, ChartLegend, LegendMark } from '@/dashboard/ChartCard';
import { slotColor, type Slot } from '@/dashboard/colors';
import { formatDay, formatDollars, formatOneDecimal, formatTickValue } from '@/dashboard/format';
import type { Tank } from '@/dashboard/metrics';
import { priceVsMpgPoints, type PriceMpgPoint } from '@/dashboard/priceVsMpg';
import type { Fillup, Vehicle } from '@/lib/api';
import { toEconomy, toPricePerVolume, type Units } from '@/lib/units';

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 };

interface Series {
  color: string;
  id: number;
  label: string;
}

interface Datum extends PriceMpgPoint {
  economy: number;
  shownPrice: number;
}

function fillupIdOf(datum: unknown): number | undefined {
  return typeof datum === 'object' && datum !== null && 'fillupId' in datum && typeof datum.fillupId === 'number'
    ? datum.fillupId
    : undefined;
}

interface PriceVsMpgChartProps {
  all: Fillup[];
  fillups: Fillup[];
  slots: Map<number, Slot>;
  tanks: Map<number, Tank>;
  units: Units;
  /** The vehicles the filters leave in, in display order. */
  vehicles: Vehicle[];
}

/** Price paid for each tank against the MPG it gave, one dot per tank. */
export function PriceVsMpgChart({ all, fillups, slots, tanks, units, vehicles }: PriceVsMpgChartProps): JSX.Element {
  const data = useMemo<Datum[]>(
    () =>
      priceVsMpgPoints(fillups, all, tanks).map((point) => ({
        ...point,
        economy: toEconomy(point.mpg, units),
        shownPrice: toPricePerVolume(point.price, units),
      })),
    [all, fillups, tanks, units],
  );
  const series: Series[] = vehicles
    .filter((vehicle) => data.some((point) => point.vehicleId === vehicle.id))
    .map((vehicle) => ({ color: slotColor(slots.get(vehicle.id) ?? null), id: vehicle.id, label: vehicle.name }));
  const unit = units === 'us' ? 'MPG' : 'L/100 km';
  const volume = units === 'us' ? 'gallon' : 'liter';

  return (
    <ChartCard
      title={units === 'us' ? 'Price vs MPG' : 'Price vs fuel economy'}
      description={`Price per ${volume} paid for each tank against the ${unit} it gave`}
      chart={
        data.length === 0 ? (
          <p className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
            Needs two full fill-ups in a row to pair a price with {unit}.
          </p>
        ) : (
          <>
            <PriceMpgPlot data={data} series={series} unit={unit} volume={volume} />
            {series.length > 1 && (
              <ChartLegend
                items={series.map((item) => ({ color: item.color, key: String(item.id), label: item.label, mark: 'dot' }))}
              />
            )}
          </>
        )
      }
      table={<PriceMpgTable data={data} series={series} unit={unit} volume={volume} />}
    />
  );
}

interface PlotProps {
  data: Datum[];
  series: Series[];
  unit: string;
  volume: string;
}

function PriceMpgPlot({ data, series, unit, volume }: PlotProps): JSX.Element {
  const byId = new Map(data.map((point) => [point.fillupId, point]));
  const names = new Map(series.map((item) => [item.id, item.label]));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ScatterChart margin={{ bottom: 16, left: 0, right: 8, top: 8 }}>
        <CartesianGrid stroke="var(--border)" />
        <XAxis
          dataKey={(point: Datum) => point.shownPrice}
          type="number"
          domain={['auto', 'auto']}
          name={`Price per ${volume}`}
          tickFormatter={(value: number) => formatDollars(value)}
          tick={axisTick}
          tickLine={false}
          axisLine={{ stroke: 'var(--input)' }}
          label={{ fill: 'var(--muted-foreground)', fontSize: 12, offset: -8, position: 'insideBottom', value: `Price per ${volume}` }}
        />
        <YAxis
          dataKey={(point: Datum) => point.economy}
          type="number"
          domain={['auto', 'auto']}
          name={unit}
          tickFormatter={(value: number) => formatTickValue(value)}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip
          cursor={false}
          isAnimationActive={false}
          content={({ active, payload }) => {
            const id = active ? fillupIdOf(payload[0]?.payload) : undefined;
            const point = id === undefined ? undefined : byId.get(id);
            return point ? (
              <div className="rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
                <p className="text-muted-foreground">
                  {formatDay(point.date)} · {names.get(point.vehicleId)}
                </p>
                <p>
                  <span className="font-semibold">
                    {formatOneDecimal(point.economy)} {unit}
                  </span>{' '}
                  <span className="text-muted-foreground">
                    at {formatDollars(point.shownPrice)} per {volume}
                  </span>
                </p>
              </div>
            ) : null;
          }}
        />
        {series.map((item) => (
          <Scatter
            key={item.id}
            name={item.label}
            data={data.filter((point) => point.vehicleId === item.id)}
            fill={item.color}
            stroke="var(--card)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        ))}
      </ScatterChart>
    </ResponsiveContainer>
  );
}

function PriceMpgTable({ data, series, unit, volume }: PlotProps): JSX.Element {
  const colors = new Map(series.map((item) => [item.id, item]));

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Vehicle</TableHead>
          <TableHead className="text-right">Per {volume}</TableHead>
          <TableHead className="text-right">{unit}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.toReversed().map((point) => {
          const item = colors.get(point.vehicleId);
          return (
            <TableRow key={point.fillupId}>
              <TableCell>{formatDay(point.date)}</TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  {item && <LegendMark color={item.color} mark="dot" />}
                  {item?.label}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatDollars(point.shownPrice)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatOneDecimal(point.economy)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
