import { useMemo, useState, type JSX } from 'react';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChartCard, LegendMark } from '@/dashboard/ChartCard';
import { fuelGrades, stationPrices, topStations, type StationPrice } from '@/dashboard/charts';
import { slotColor } from '@/dashboard/colors';
import { formatDollars, formatOneDecimal } from '@/dashboard/format';
import type { Fillup, Station } from '@/lib/api';
import { toPricePerVolume, toVolume, type Units } from '@/lib/units';

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 };
const selectClass =
  'h-6 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

interface StationPriceChartProps {
  fillups: Fillup[];
  slots: Map<number, number>;
  stations: Station[];
  units: Units;
}

/** Gallon-weighted price per featured station, one fuel grade at a time so grades don't skew the average. */
export function StationPriceChart({ fillups, slots, stations, units }: StationPriceChartProps): JSX.Element {
  const grades = useMemo(() => fuelGrades(fillups), [fillups]);
  const [chosen, setChosen] = useState<string | null>(null);
  const grade = grades.find((option) => option.key === chosen) ?? grades[0];
  const bars = useMemo(
    () => (grade ? stationPrices(fillups, stations, slots, grade.key) : []),
    [fillups, grade, slots, stations],
  );
  const designated = bars.some((bar) => stations.some((station) => station.id === bar.stationId && station.isDesignated));
  const hasDesignated = stations.some((station) => station.isDesignated);
  const unit = units === 'us' ? 'gallon' : 'liter';

  return (
    <ChartCard
      title="Station price comparison"
      description={priceDescription(unit, designated, hasDesignated)}
      controls={
        grades.length > 1 && (
          <select
            aria-label="Fuel grade"
            className={selectClass}
            value={grade?.key ?? ''}
            onChange={(event) => setChosen(event.target.value)}
          >
            {grades.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        )
      }
      chart={
        bars.length > 0 ? (
          <PricePlot bars={bars} units={units} />
        ) : (
          <p className="text-sm text-muted-foreground">No fill-ups at a known station for this grade.</p>
        )
      }
      table={<PriceTable bars={bars} unit={unit} units={units} />}
    />
  );
}

/** Says which rule picked the bars: designated stations, or the top 5 when none of them sold this grade in range. */
function priceDescription(unit: string, designated: boolean, hasDesignated: boolean): string {
  if (designated) {
    return `Average price per ${unit} at designated stations`;
  }

  const top = `Average price per ${unit} at the top ${topStations} stations`;
  return hasDesignated ? `${top}; no designated station has this grade in this range` : top;
}

interface Datum extends StationPrice {
  shown: number;
}

interface PlotProps {
  bars: StationPrice[];
  units: Units;
}

function PricePlot({ bars, units }: PlotProps): JSX.Element {
  const data: Datum[] = bars.map((bar) => ({ ...bar, shown: toPricePerVolume(bar.price, units) }));
  const byKey = new Map(data.map((bar) => [bar.key, bar]));

  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 44 + 16)}>
      <BarChart data={data} layout="vertical" margin={{ bottom: 0, left: 0, right: 56, top: 0 }}>
        <XAxis type="number" hide domain={[0, 'dataMax']} />
        <YAxis
          type="category"
          dataKey={(bar: Datum) => bar.key}
          tickFormatter={(key: string) => byKey.get(key)?.label ?? ''}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={128}
        />
        <Tooltip
          cursor={{ fill: 'var(--muted)' }}
          isAnimationActive={false}
          content={({ active, label }) => {
            const bar = active ? byKey.get(String(label)) : undefined;
            return bar ? (
              <div className="rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
                <p>
                  <span className="font-semibold">{formatDollars(bar.shown)}</span>{' '}
                  <span className="text-muted-foreground">{bar.label}</span>
                </p>
                <p className="text-muted-foreground">
                  {bar.fillups} {bar.fillups === 1 ? 'fill-up' : 'fill-ups'}
                </p>
              </div>
            ) : null;
          }}
        />
        <Bar dataKey={(bar: Datum) => bar.shown} radius={[0, 4, 4, 0]} barSize={24} isAnimationActive={false}>
          {data.map((bar) => (
            <Cell key={bar.key} fill={slotColor(bar.slot)} />
          ))}
          <LabelList
            dataKey={(bar: Datum) => bar.shown}
            position="right"
            formatter={(value: unknown) => (typeof value === 'number' ? formatDollars(value) : '')}
            fill="var(--foreground)"
            fontSize={12}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

interface TableProps extends PlotProps {
  unit: string;
}

function PriceTable({ bars, unit, units }: TableProps): JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Station</TableHead>
          <TableHead className="text-right">Fill-ups</TableHead>
          <TableHead className="text-right">{units === 'us' ? 'Gallons' : 'Liters'}</TableHead>
          <TableHead className="text-right">Per {unit}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {bars.map((bar) => (
          <TableRow key={bar.key}>
            <TableCell>
              <span className="flex items-center gap-2">
                <LegendMark color={slotColor(bar.slot)} mark="dot" />
                {bar.label}
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{bar.fillups}</TableCell>
            <TableCell className="text-right tabular-nums">{formatOneDecimal(toVolume(bar.gallons, units))}</TableCell>
            <TableCell className="text-right tabular-nums">{formatDollars(toPricePerVolume(bar.price, units))}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
