import type { JSX } from 'react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ImportStages } from '@/import/ImportStages';
import { IssueTable } from '@/import/IssueTable';
import type { ImportRow } from '@/lib/api';
import type { RowProblem } from '@/lib/gasbuddyCsv';
import type { ImportProgress } from '@/realtime/events';

const previewRowCount = 20;

interface PreviewStepProps {
  error: string | null;
  flagged: RowProblem[];
  isImporting: boolean;
  onBack: () => void;
  onImport: () => void;
  /** The running import's real-time events; null when real-time is off or not connected. */
  progress: ImportProgress[] | null;
  rows: ImportRow[];
  unparseable: RowProblem[];
}

export function PreviewStep({
  error,
  flagged,
  isImporting,
  onBack,
  onImport,
  progress,
  rows,
  unparseable,
}: PreviewStepProps): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">
        {rows.length} {rows.length === 1 ? 'row' : 'rows'} ready to import.
        {unparseable.length > 0 &&
          ` ${unparseable.length} unreadable ${unparseable.length === 1 ? 'row' : 'rows'} will be left out.`}
        {flagged.length > 0 &&
          ` ${flagged.length} flagged ${flagged.length === 1 ? 'row' : 'rows'} will be checked by the server.`}
      </p>
      <section aria-label="Preview" className="flex flex-col gap-2">
        <h3 className="font-medium">First {Math.min(previewRowCount, rows.length)} rows</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Vehicle</TableHead>
              <TableHead>Station</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Odometer</TableHead>
              <TableHead>Full</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, previewRowCount).map((row) => (
              <TableRow key={`${row.file ?? ''}:${row.rowNumber}`}>
                <TableCell>{row.date}</TableCell>
                <TableCell>{row.vehicle}</TableCell>
                <TableCell>{row.location}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.quantity} {row.unit}
                </TableCell>
                <TableCell className="text-right tabular-nums">{row.unitPrice.toFixed(2)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.totalCost.toFixed(2)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.odometer}</TableCell>
                <TableCell>{row.isFull ? 'Yes' : 'No'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <IssueTable
        title="Flagged"
        description="These rows are still sent. The server applies the same checks and reports the ones it skips."
        issues={flagged}
      />
      <IssueTable
        title="Unreadable"
        description="These rows are not sent. Fix them in the file and import it again; rows already imported are skipped as duplicates."
        issues={unparseable}
      />
      {isImporting && progress && <ImportStages events={progress} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Import failed: {error}
        </p>
      )}
      <div className="flex justify-between">
        <Button variant="outline" disabled={isImporting} onClick={onBack}>
          Back
        </Button>
        <Button disabled={isImporting || rows.length === 0} onClick={onImport}>
          {isImporting ? 'Importing…' : `Import ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`}
        </Button>
      </div>
    </div>
  );
}
