import { useMemo, useState, type JSX } from 'react';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { stationName } from '@/dashboard/charts';
import { formatDay, formatDollars, formatOneDecimal } from '@/dashboard/format';
import { stationStats, type StationStats } from '@/dashboard/stations';
import type { Fillup, Station } from '@/lib/api';
import { useFillups, useStations } from '@/lib/queries';
import { toPricePerVolume, toVolume } from '@/lib/units';
import { useUnits } from '@/lib/useUnits';
import { EditStationDialog, MergeStationDialog } from '@/stations/StationDialogs';

export function Stations(): JSX.Element {
  const stations = useStations();
  const fillups = useFillups();
  const isError = stations.isError || fillups.isError;

  return (
    <AppPage title="Stations">
      {(stations.isPending || fillups.isPending) && !isError && (
        <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-lg bg-muted" />
      )}
      {isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not reach the API.
        </p>
      )}
      {stations.isSuccess && fillups.isSuccess && (
        <StationList fillups={fillups.data} stations={stations.data} />
      )}
    </AppPage>
  );
}

interface StationRow {
  label: string;
  station: Station;
  stats: StationStats | undefined;
}

function StationList({ fillups, stations }: { fillups: Fillup[]; stations: Station[] }): JSX.Element {
  const { user } = useAuth();
  const [units] = useUnits();
  const [editing, setEditing] = useState<Station | null>(null);
  const [merging, setMerging] = useState<StationRow | null>(null);
  const canEdit = user !== null && !user.isAnonymous;
  const rows = useMemo<StationRow[]>(() => {
    const stats = stationStats(fillups);
    return stations
      .map((station) => ({ label: stationName(station, station.id), station, stats: stats.get(station.id) }))
      .toSorted(
        (a, b) => (b.stats?.fillups ?? 0) - (a.stats?.fillups ?? 0) || a.label.localeCompare(b.label),
      );
  }, [fillups, stations]);
  const isUs = units === 'us';

  if (stations.length === 0) {
    return <p className="text-sm text-muted-foreground">No stations yet. Stations come in with imported fill-ups.</p>;
  }

  return (
    <Card>
      <CardContent>
        <Table aria-label="Stations">
          <TableHeader>
            <TableRow>
              <TableHead>Station</TableHead>
              <TableHead className="text-right">Fill-ups</TableHead>
              <TableHead className="text-right">{isUs ? 'Gallons' : 'Liters'}</TableHead>
              <TableHead className="text-right">{isUs ? 'Avg per gallon' : 'Avg per liter'}</TableHead>
              <TableHead>Last visit</TableHead>
              {canEdit && (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ label, station, stats }) => (
              <TableRow key={station.id}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{label}</span>
                    {station.isDesignated && <Badge variant="secondary">Designated</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[station.nickname ? station.name : null, station.address, station.city]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </TableCell>
                <TableCell className="text-right tabular-nums">{stats?.fillups ?? 0}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {stats ? formatOneDecimal(toVolume(stats.gallons, units)) : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {stats ? formatDollars(toPricePerVolume(stats.averagePrice, units)) : '—'}
                </TableCell>
                <TableCell className="whitespace-nowrap">{stats ? formatDay(stats.lastVisit) : '—'}</TableCell>
                {canEdit && (
                  <TableCell>
                    <span className="flex justify-end gap-1">
                      <Button size="xs" variant="ghost" aria-label={`Edit ${label}`} onClick={() => setEditing(station)}>
                        Edit
                      </Button>
                      {stations.length > 1 && (
                        <Button
                          size="xs"
                          variant="ghost"
                          aria-label={`Merge ${label}`}
                          onClick={() => setMerging({ label, station, stats })}
                        >
                          Merge
                        </Button>
                      )}
                    </span>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {canEdit && (
          <>
            <EditStationDialog station={editing} onClose={() => setEditing(null)} />
            <MergeStationDialog
              fillups={merging?.stats?.fillups ?? 0}
              station={merging?.station ?? null}
              stations={stations}
              onClose={() => setMerging(null)}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
