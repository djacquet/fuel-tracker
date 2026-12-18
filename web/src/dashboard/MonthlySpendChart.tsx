import { useMemo, type JSX } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChartCard, ChartLegend, LegendMark } from '@/dashboard/ChartCard';
import { monthlySpend, timeTicks, type MonthRow } from '@/dashboard/charts';
import { slotColor, type Slot } from '@/dashboard/colors';
import { amountFormatter, formatDollars, formatMonth, formatTick } from '@/dashboard/format';
import type { Fillup, Vehicle } from '@/lib/api';

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 };
const wholeDollars = new Intl.NumberFormat('en-US', { currency: 'USD', maximumFractionDigits: 0, style: 'currency' });

interface Series {
  color: string;
  id: number;
  label: string;
}

interface MonthlySpendChartProps {
  fillups: Fillup[];
  slots: Map<number, Slot>;
  /** The vehicles the filters leave in, in display order. */
  vehicles: Vehicle[];
}

export function MonthlySpendChart({ fillups, slots, vehicles }: MonthlySpendChartProps): JSX.Element {
  const rows = useMemo(() => monthlySpend(fillups), [fillups]);
  const series: Series[] = vehicles
    .filter((vehicle) => fillups.some((fillup) => fillup.vehicleId === vehicle.id))
    .map((vehicle) => ({ color: slotColor(slots.get(vehicle.id) ?? null), id: vehicle.id, label: vehicle.name }));

  return (
    <ChartCard
      title="Monthly spend"
      description="Total paid for fuel each month"
      chart={
        <>
          <SpendPlot rows={rows} series={series} />
          {series.length > 1 && (
            <ChartLegend items={series.map((item) => ({ ...item, key: String(item.id), mark: 'dot' }))} />
          )}
        </>
      }
      table={<SpendTable rows={rows} series={series} />}
    />
  );
}

interface PlotProps {
  rows: MonthRow[];
  series: Series[];
}

function SpendPlot({ rows, series }: PlotProps): JSX.Element {
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  const { stepMonths, ticks } = timeTicks(rows[0]?.time ?? 0, rows.at(-1)?.time ?? 0);
  const tickMonths = ticks.map((time) => new Date(time).toISOString().slice(0, 7));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} margin={{ bottom: 0, left: 0, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey={(row: MonthRow) => row.month}
          ticks={tickMonths.length > 1 ? tickMonths : undefined}
          tickFormatter={(month: string) => formatTick(Date.parse(`${month}-01T00:00:00Z`), stepMonths)}
          tick={axisTick}
          tickLine={false}
          axisLine={{ stroke: 'var(--input)' }}
        />
        <YAxis
          tickFormatter={(value: number) => wholeDollars.format(value)}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={56}
        />
        <Tooltip
          cursor={{ fill: 'var(--muted)' }}
          isAnimationActive={false}
          content={({ active, label }) => {
            const row = active ? byMonth.get(String(label)) : undefined;
            return row ? <SpendTooltip row={row} series={series} /> : null;
          }}
        />
        {series.map((item) => (
          <Bar
            key={item.id}
            name={item.label}
            dataKey={(row: MonthRow) => row.totals.get(item.id) ?? 0}
            stackId="spend"
            fill={item.color}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

function SpendTooltip({ row, series }: { row: MonthRow; series: Series[] }): JSX.Element {
  return (
    <div className="grid gap-1 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <p className="text-muted-foreground">{formatMonth(row.time)}</p>
      {series.length > 1 &&
        series.map((item) => {
          const total = row.totals.get(item.id);
          return (
            total !== undefined && (
              <p key={item.id} className="flex items-center gap-1.5">
                <LegendMark color={item.color} mark="dot" />
                <span className="font-semibold">{formatDollars(total)}</span>
                <span className="text-muted-foreground">{item.label}</span>
              </p>
            )
          );
        })}
      <p>
        <span className="font-semibold">{formatDollars(row.total)}</span>{' '}
        <span className="text-muted-foreground">Total</span>
      </p>
    </div>
  );
}

function SpendTable({ rows, series }: PlotProps): JSX.Element {
  const format = amountFormatter(rows.map((row) => row.total));
  const perVehicle = series.length > 1;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Month</TableHead>
          {perVehicle &&
            series.map((item) => (
              <TableHead key={item.id} className="text-right">
                {item.label}
              </TableHead>
            ))}
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.toReversed().map((row) => (
          <TableRow key={row.month}>
            <TableCell>{formatMonth(row.time)}</TableCell>
            {perVehicle &&
              series.map((item) => (
                <TableCell key={item.id} className="text-right tabular-nums">
                  {format(row.totals.get(item.id) ?? 0)}
                </TableCell>
              ))}
            <TableCell className="text-right tabular-nums">{format(row.total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
