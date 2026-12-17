import { useId, useState, type JSX, type ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Segmented } from '@/dashboard/Segmented';

type View = 'chart' | 'table';

const viewOptions = [
  { label: 'Chart', value: 'chart' },
  { label: 'Table', value: 'table' },
] as const;

interface ChartCardProps {
  chart: ReactNode;
  /** Toggles that change how this chart draws the same data, such as dollars or gallons. */
  controls?: ReactNode;
  description?: string;
  table: ReactNode;
  title: string;
}

/** A chart with a table of the same numbers behind a Chart/Table switch, so no value is color or hover only. */
export function ChartCard({ chart, controls, description, table, title }: ChartCardProps): JSX.Element {
  const [view, setView] = useState<View>('chart');
  const name = useId();

  return (
    <Card role="region" aria-label={title}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {controls}
          <Segmented label={`${title} view`} name={name} onChange={setView} options={viewOptions} value={view} />
        </div>
      </CardHeader>
      <CardContent>{view === 'chart' ? chart : <div className="max-h-72 overflow-y-auto">{table}</div>}</CardContent>
    </Card>
  );
}

interface LegendItem {
  color: string;
  key: string;
  label: string;
  /** Mirrors the mark: a short line for lines, a dot for points, a ring for outliers. */
  mark: 'dot' | 'line' | 'ring';
}

export function ChartLegend({ items }: { items: LegendItem[] }): JSX.Element {
  return (
    <ul aria-label="Legend" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <LegendMark color={item.color} mark={item.mark} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function LegendMark({ color, mark }: Pick<LegendItem, 'color' | 'mark'>): JSX.Element {
  return (
    <svg aria-hidden width="14" height="10" viewBox="0 0 14 10" className="shrink-0">
      {mark === 'line' && <line x1="1" x2="13" y1="5" y2="5" stroke={color} strokeWidth="2" strokeLinecap="round" />}
      {mark === 'dot' && <circle cx="7" cy="5" r="4" fill={color} />}
      {mark === 'ring' && <circle cx="7" cy="5" r="3.5" fill="none" stroke={color} strokeWidth="2" />}
    </svg>
  );
}
