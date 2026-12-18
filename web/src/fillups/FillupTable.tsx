import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Pencil, Trash2 } from 'lucide-react';
import { useId, useMemo, useState, type JSX, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDay, formatDollars, formatOneDecimal } from '@/dashboard/format';
import { DeleteFillupDialog, FillupDialog } from '@/fillups/FillupDialogs';
import { fillupRows, searchRows, type FillupRow } from '@/fillups/rows';
import type { Fillup, Station, Vehicle } from '@/lib/api';
import { toEconomy, toPricePerVolume, toVolume, type Units } from '@/lib/units';

const pageSize = 50;

const features = tableFeatures({
  paginatedRowModel: createPaginatedRowModel(),
  rowPaginationFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic, text: sortFn_text },
});

type Features = typeof features;

const column = createColumnHelper<Features, FillupRow>();
/** A column of any value type; the helper's own array type, so each column keeps its value type. */
type FillupColumn = ReturnType<typeof column.columns>[number];
const wholeNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const threeDecimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, minimumFractionDigits: 3 });

interface FillupTableProps {
  canEdit: boolean;
  /** The fill-ups the filters leave in. */
  fillups: Fillup[];
  /** Hides the vehicle column and preselects this vehicle when adding. */
  onlyVehicle: Vehicle | null;
  stations: Station[];
  units: Units;
  vehicles: Vehicle[];
}

/** Sortable, searchable fill-ups, 50 a page; signed-in users can add, edit and delete. */
export function FillupTable({ canEdit, fillups, onlyVehicle, stations, units, vehicles }: FillupTableProps): JSX.Element {
  const id = useId();
  const [search, setSearch] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [editing, setEditing] = useState<Fillup | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [deleting, setDeleting] = useState<FillupRow | null>(null);
  const all = useMemo(() => fillupRows(fillups, stations, vehicles), [fillups, stations, vehicles]);
  const rows = useMemo(() => searchRows(all, search, flaggedOnly), [all, search, flaggedOnly]);
  const fuelTypes = useMemo(
    () => [...new Set(fillups.flatMap((fillup) => (fillup.fuelType ? [fillup.fuelType] : [])))].toSorted(),
    [fillups],
  );
  const columns = useMemo(
    () => fillupColumns(units, onlyVehicle === null, canEdit, setEditing, setDeleting),
    [canEdit, onlyVehicle, units],
  );
  const table = useTable({
    columns,
    data: rows,
    features,
    getRowId: (row) => String(row.fillup.id),
    initialState: { pagination: { pageIndex: 0, pageSize }, sorting: [{ desc: true, id: 'date' }] },
  });
  const pageCount = table.getPageCount();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Input
          type="search"
          aria-label="Search station and notes"
          placeholder="Search station or notes"
          className="w-56"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-flagged`}
            checked={flaggedOnly}
            onCheckedChange={(checked) => setFlaggedOnly(checked === true)}
          />
          <Label htmlFor={`${id}-flagged`}>Flagged only</Label>
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {rows.length === 1 ? '1 fill-up' : `${wholeNumber.format(rows.length)} fill-ups`}
        </p>
        {canEdit && (
          <Button className="sm:ml-auto" onClick={() => setIsAdding(true)}>
            Add fill-up
          </Button>
        )}
      </div>
      <Table aria-label="Fill-ups">
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const isNumber = numberColumns.has(header.column.id);
                return (
                  <TableHead
                    key={header.id}
                    className={isNumber ? 'text-right' : undefined}
                    aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                  >
                    {header.column.getCanSort() ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-foreground"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <table.FlexRender header={header} />
                        {sorted === 'asc' ? (
                          <ArrowUp aria-hidden className="size-3.5" />
                        ) : sorted === 'desc' ? (
                          <ArrowDown aria-hidden className="size-3.5" />
                        ) : (
                          <ArrowUpDown aria-hidden className="size-3.5 opacity-40" />
                        )}
                      </button>
                    ) : (
                      <table.FlexRender header={header} />
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getAllCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={numberColumns.has(cell.column.id) ? 'text-right tabular-nums' : undefined}
                >
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          No fill-ups match.
        </p>
      )}
      {pageCount > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            Previous
          </Button>
          <span className="tabular-nums text-muted-foreground">
            Page {table.state.pagination.pageIndex + 1} of {pageCount}
          </span>
          <Button size="sm" variant="outline" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            Next
          </Button>
        </nav>
      )}
      {canEdit && (
        <>
          <FillupDialog
            fillup={editing}
            fuelTypes={fuelTypes}
            open={isAdding || editing !== null}
            onOpenChange={(open) => {
              if (!open) {
                setIsAdding(false);
                setEditing(null);
              }
            }}
            stations={stations}
            vehicleId={onlyVehicle?.id ?? (vehicles.length === 1 ? (vehicles[0]?.id ?? null) : null)}
            vehicles={vehicles}
          />
          <DeleteFillupDialog
            fillup={deleting?.fillup ?? null}
            vehicleName={deleting?.vehicle ?? ''}
            onClose={() => setDeleting(null)}
          />
        </>
      )}
    </div>
  );
}

const numberColumns = new Set(['odometer', 'gallons', 'price', 'total', 'mpg']);

function fillupColumns(
  units: Units,
  showVehicle: boolean,
  canEdit: boolean,
  onEdit: (fillup: Fillup) => void,
  onDelete: (row: FillupRow) => void,
): FillupColumn[] {
  const isUs = units === 'us';
  const columns: FillupColumn[] = [
    column.accessor((row) => row.fillup.date, {
      id: 'date',
      header: 'Date',
      sortFn: 'basic',
      sortDescFirst: true,
      cell: (info) => <span className="whitespace-nowrap">{formatDay(info.getValue())}</span>,
    }),
    ...(showVehicle
      ? [column.accessor((row) => row.vehicle, { id: 'vehicle', header: 'Vehicle', sortFn: 'text' })]
      : []),
    column.accessor((row) => row.station, {
      id: 'station',
      header: 'Station',
      sortFn: 'text',
      cell: (info) => info.getValue() || '—',
    }),
    column.accessor((row) => row.fillup.odometer, {
      id: 'odometer',
      header: 'Odometer',
      sortFn: 'basic',
      sortDescFirst: true,
      cell: (info) => wholeNumber.format(info.getValue()),
    }),
    column.accessor((row) => row.fillup.gallons, {
      id: 'gallons',
      header: isUs ? 'Gallons' : 'Liters',
      sortFn: 'basic',
      sortDescFirst: true,
      cell: (info) => formatVolume(toVolume(info.getValue(), units)),
    }),
    column.accessor((row) => row.fillup.pricePerGallon, {
      id: 'price',
      header: isUs ? 'Per gallon' : 'Per liter',
      sortFn: 'basic',
      sortDescFirst: true,
      cell: (info) => formatDollars(toPricePerVolume(info.getValue(), units)),
    }),
    column.accessor((row) => row.fillup.totalCost, {
      id: 'total',
      header: 'Total',
      sortFn: 'basic',
      sortDescFirst: true,
      cell: (info) => formatDollars(info.getValue()),
    }),
    column.accessor((row) => row.fillup.mpg ?? undefined, {
      id: 'mpg',
      header: isUs ? 'MPG' : 'L/100 km',
      sortFn: 'basic',
      sortDescFirst: true,
      sortUndefined: 'last',
      cell: (info) => <Economy fillup={info.row.original.fillup} units={units} />,
    }),
    column.accessor((row) => row.fillup.isFull, {
      id: 'full',
      header: 'Fill',
      sortFn: 'basic',
      cell: (info) => (info.getValue() ? 'Full' : 'Partial'),
    }),
    column.accessor((row) => row.fillup.notes ?? '', {
      id: 'notes',
      header: 'Notes',
      sortFn: 'text',
      cell: (info) => (
        <span className="block max-w-40 truncate" title={info.getValue()}>
          {info.getValue()}
        </span>
      ),
    }),
  ];

  if (canEdit) {
    columns.push(
      column.display({
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        cell: (info) => (
          <RowActions
            label={`${info.row.original.vehicle}, ${formatDay(info.row.original.fillup.date)}`}
            onDelete={() => onDelete(info.row.original)}
            onEdit={() => onEdit(info.row.original.fillup)}
          />
        ),
      }),
    );
  }

  return columns;
}

function formatVolume(value: number): string {
  return threeDecimals.format(value);
}

function Economy({ fillup, units }: { fillup: Fillup; units: Units }): ReactNode {
  if (fillup.mpg === null) {
    return <span className="text-muted-foreground">—</span>;
  }

  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      {fillup.mpgMismatch && fillup.gasBuddyMpg !== null && (
        <Badge variant="outline" title="GasBuddy worked out a different value">
          GasBuddy {formatOneDecimal(toEconomy(fillup.gasBuddyMpg, units))}
        </Badge>
      )}
      {formatOneDecimal(toEconomy(fillup.mpg, units))}
    </span>
  );
}

interface RowActionsProps {
  label: string;
  onDelete: () => void;
  onEdit: () => void;
}

function RowActions({ label, onDelete, onEdit }: RowActionsProps): JSX.Element {
  return (
    <span className="flex justify-end gap-1">
      <Button size="icon-xs" variant="ghost" aria-label={`Edit ${label}`} title="Edit" onClick={onEdit}>
        <Pencil aria-hidden />
      </Button>
      <Button size="icon-xs" variant="ghost" aria-label={`Delete ${label}`} title="Delete" onClick={onDelete}>
        <Trash2 aria-hidden />
      </Button>
    </span>
  );
}
