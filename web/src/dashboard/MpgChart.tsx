import { useMemo, type JSX } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChartCard, ChartLegend, LegendMark } from '@/dashboard/ChartCard';
import { mpgPoints, mpgRows, timeTicks, trendFillups, type MpgPoint, type MpgRow } from '@/dashboard/charts';
import { slotColor, type Slot } from '@/dashboard/colors';
import { formatDate, formatOneDecimal, formatTick, formatTickValue } from '@/dashboard/format';
import type { Tank } from '@/dashboard/metrics';
import type { Fillup, Vehicle } from '@/lib/api';
import { toEconomy, type Units } from '@/lib/units';

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 };

interface Series {
  color: string;
  id: number;
  label: string;
}

interface MpgChartProps {
  all: Fillup[];
  fillups: Fillup[];
  slots: Map<number, Slot>;
  tanks: Map<number, Tank>;
  units: Units;
  /** The vehicles the filters leave in, in display order. */
  vehicles: Vehicle[];
}

export function MpgChart({ all, fillups, slots, tanks, units, vehicles }: MpgChartProps): JSX.Element {
  const points = useMemo(() => mpgPoints(fillups, all, tanks), [all, fillups, tanks]);
  const rows = useMemo(() => mpgRows(points), [points]);
  const series: Series[] = vehicles
    .filter((vehicle) => points.some((point) => point.vehicleId === vehicle.id))
    .map((vehicle) => ({ color: slotColor(slots.get(vehicle.id) ?? null), id: vehicle.id, label: vehicle.name }));
  const unit = units === 'us' ? 'MPG' : 'L/100 km';
  const hasOutliers = points.some((point) => point.isOutlier);

  function economyOf(value: number | undefined): number | undefined {
    return value === undefined ? undefined : toEconomy(value, units);
  }

  return (
    <ChartCard
      title={units === 'us' ? 'MPG over time' : 'Fuel economy over time'}
      description={`${unit} per full fill-up, with a ${trendFillups}-fill-up trend`}
      chart={
        rows.length === 0 ? (
          <p className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
            Needs two full fill-ups in a row to work out {unit}.
          </p>
        ) : (
          <>
            <MpgPlot economyOf={economyOf} rows={rows} series={series} unit={unit} />
            {(series.length > 1 || hasOutliers) && (
              <ChartLegend
                items={[
                  ...(series.length > 1
                    ? series.map((item) => ({ color: item.color, key: String(item.id), label: item.label, mark: 'dot' as const }))
                    : []),
                  ...(hasOutliers
                    ? [{ color: 'var(--muted-foreground)', key: 'outlier', label: 'More than 25% from usual', mark: 'ring' as const }]
                    : []),
                ]}
              />
            )}
          </>
        )
      }
      table={<MpgTable economyOf={economyOf} points={points} series={series} unit={unit} />}
    />
  );
}

interface PlotProps {
  economyOf: (value: number | undefined) => number | undefined;
  rows: MpgRow[];
  series: Series[];
  unit: string;
}

interface RingProps {
  cx?: number;
  cy?: number;
  fill?: string;
}

/** An outlier: a hollow ring in the vehicle's color, so it reads apart from the usual dots. */
function OutlierRing({ cx, cy, fill }: RingProps): JSX.Element | null {
  if (cx === undefined || cy === undefined || !Number.isFinite(cx) || !Number.isFinite(cy)) {
    return null;
  }

  return <circle cx={cx} cy={cy} r={5} fill="var(--card)" stroke={fill} strokeWidth={2} />;
}

function MpgPlot({ economyOf, rows, series, unit }: PlotProps): JSX.Element {
  const byTime = new Map(rows.map((row) => [row.time, row]));
  const min = rows[0]?.time ?? 0;
  const max = rows.at(-1)?.time ?? 0;
  const { stepMonths, ticks } = timeTicks(min, max);

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={rows} margin={{ bottom: 0, left: 0, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey={(row: MpgRow) => row.time}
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
          tickFormatter={(value: number) => formatTickValue(value)}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip
          cursor={{ stroke: 'var(--input)' }}
          isAnimationActive={false}
          content={({ active, label }) => {
            const row = active ? byTime.get(Number(label)) : undefined;
            return row ? <MpgTooltip economyOf={economyOf} row={row} series={series} unit={unit} /> : null;
          }}
        />
        {series.map((item) => (
          <Line
            key={`trend-${item.id}`}
            name={`${item.label} trend`}
            dataKey={(row: MpgRow) => economyOf(row.points.get(item.id)?.trend)}
            stroke={item.color}
            strokeOpacity={0.6}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            type="monotone"
            dot={false}
            activeDot={false}
            connectNulls
            isAnimationActive={false}
          />
        ))}
        {series.map((item) => (
          <Scatter
            key={`dots-${item.id}`}
            name={item.label}
            dataKey={(row: MpgRow) => {
              const point = row.points.get(item.id);
              return point && !point.isOutlier ? economyOf(point.mpg) : undefined;
            }}
            fill={item.color}
            stroke="var(--card)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        ))}
        {series.map((item) => (
          <Scatter
            key={`outliers-${item.id}`}
            name={`${item.label} outliers`}
            dataKey={(row: MpgRow) => {
              const point = row.points.get(item.id);
              return point?.isOutlier ? economyOf(point.mpg) : undefined;
            }}
            fill={item.color}
            shape={<OutlierRing />}
            isAnimationActive={false}
          />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

interface TooltipProps extends Omit<PlotProps, 'rows'> {
  row: MpgRow;
}

function MpgTooltip({ economyOf, row, series, unit }: TooltipProps): JSX.Element {
  return (
    <div className="grid gap-1.5 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <p className="text-muted-foreground">{formatDate(row.time)}</p>
      {series.map((item) => {
        const point = row.points.get(item.id);
        return (
          point && (
            <div key={item.id} className="flex items-start gap-1.5">
              <span className="mt-0.5">
                <LegendMark color={item.color} mark={point.isOutlier ? 'ring' : 'dot'} />
              </span>
              <div>
                <p>
                  <span className="font-semibold">
                    {formatOneDecimal(economyOf(point.mpg) ?? 0)} {unit}
                  </span>{' '}
                  <span className="text-muted-foreground">{item.label}</span>
                </p>
                <p className="text-muted-foreground">
                  Trend {formatOneDecimal(economyOf(point.trend) ?? 0)}
                  {point.isOutlier && ' · more than 25% from usual'}
                </p>
              </div>
            </div>
          )
        );
      })}
    </div>
  );
}

interface TableProps {
  economyOf: (value: number | undefined) => number | undefined;
  points: MpgPoint[];
  series: Series[];
  unit: string;
}

function MpgTable({ economyOf, points, series, unit }: TableProps): JSX.Element {
  const names = new Map(series.map((item) => [item.id, item.label]));

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Vehicle</TableHead>
          <TableHead className="text-right">{unit}</TableHead>
          <TableHead className="text-right">Trend</TableHead>
          <TableHead>Note</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {points.toReversed().map((point) => (
          <TableRow key={point.fillupId}>
            <TableCell>{formatDate(point.time)}</TableCell>
            <TableCell>{names.get(point.vehicleId)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatOneDecimal(economyOf(point.mpg) ?? 0)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatOneDecimal(economyOf(point.trend) ?? 0)}</TableCell>
            <TableCell>{point.isOutlier ? 'More than 25% from usual' : ''}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
