import type { JSX, ReactNode } from 'react';
import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LegendMark } from '@/dashboard/ChartCard';
import type { Slice } from '@/dashboard/charts';
import { otherColor, slotColor } from '@/dashboard/colors';
import { formatShare } from '@/dashboard/format';

interface Datum extends Slice {
  fill: string;
}

function colorOf(slice: Slice): string {
  return slice.isOther ? otherColor : slotColor(slice.slot);
}

interface DonutProps {
  /** Shown in the hole, such as the total. */
  center?: ReactNode;
  format: (value: number) => string;
  slices: Slice[];
}

/** A donut with each slice named beside it, so the legend doubles as the direct labels. */
export function DonutChart({ center, format, slices }: DonutProps): JSX.Element {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const data: Datum[] = slices.map((slice) => ({ ...slice, fill: colorOf(slice) }));
  const byLabel = new Map(slices.map((slice) => [slice.label, slice]));

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-4 @xl:flex-row">
        <div className="relative size-48 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey={(datum: Datum) => datum.value}
                nameKey={(datum: Datum) => datum.label}
                innerRadius="62%"
                outerRadius="100%"
                startAngle={90}
                endAngle={-270}
                stroke="var(--card)"
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Tooltip
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const slice = active ? byLabel.get(String(payload[0]?.name)) : undefined;
                  return slice ? (
                    <div className="rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10">
                      <p>
                        <span className="font-semibold">{format(slice.value)}</span>{' '}
                        <span className="text-muted-foreground">{formatShare(slice.value / total)}</span>
                      </p>
                      <p className="text-muted-foreground">{slice.label}</p>
                    </div>
                  ) : null;
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          {center && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              {center}
            </div>
          )}
        </div>
        <ul aria-label="Legend" className="grid w-full min-w-0 grid-cols-1 gap-1.5 text-sm">
          {slices.map((slice) => (
            <li key={slice.key} className="flex items-center gap-2">
              <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="shrink-0">
                <rect width="10" height="10" rx="2" fill={colorOf(slice)} />
              </svg>
              <span className="min-w-0 flex-1 break-words" title={slice.label}>
                {slice.label}
              </span>
              <span className="tabular-nums">{format(slice.value)}</span>
              <span className="w-10 text-right text-muted-foreground tabular-nums">{formatShare(slice.value / total)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

interface SliceTableProps {
  format: (value: number) => string;
  heading: string;
  measure: string;
  slices: Slice[];
}

export function SliceTable({ format, heading, measure, slices }: SliceTableProps): JSX.Element {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{heading}</TableHead>
          <TableHead className="text-right">{measure}</TableHead>
          <TableHead className="text-right">Share</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {slices.map((slice) => (
          <TableRow key={slice.key}>
            <TableCell>
              <span className="flex items-center gap-2">
                <LegendMark color={colorOf(slice)} mark="dot" />
                {slice.label}
              </span>
            </TableCell>
            <TableCell className="text-right tabular-nums">{format(slice.value)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatShare(slice.value / total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell>Total</TableCell>
          <TableCell className="text-right tabular-nums">{format(total)}</TableCell>
          <TableCell className="text-right tabular-nums">{formatShare(1)}</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}
