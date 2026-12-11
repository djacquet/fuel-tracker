import type { JSX } from 'react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { maxImportRows } from '@/lib/api';
import type { ParsedFile } from '@/lib/gasbuddyCsv';

interface UploadStepProps {
  canContinue: boolean;
  files: ParsedFile[];
  onFiles: (files: File[]) => void;
  onNext: () => void;
}

export function UploadStep({ canContinue, files, onFiles, onNext }: UploadStepProps): JSX.Element {
  const rowCount = files.reduce((total, file) => total + file.rows.length, 0);
  const hasFileErrors = files.some((file) => file.errors.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Export each year from GasBuddy (Settings, Profile Settings, Vehicle &amp; Driving Data, Export
        Fuel), then pick the files here. They are read in your browser.
      </p>
      <label className="flex flex-col gap-2 text-sm font-medium">
        GasBuddy CSV files
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1"
          onChange={(event) => onFiles([...(event.target.files ?? [])])}
        />
      </label>
      {files.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>File</TableHead>
              <TableHead className="text-right">Rows</TableHead>
              <TableHead className="text-right">Unreadable</TableHead>
              <TableHead>Problem</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {files.map((file, index) => (
              <TableRow key={`${index}:${file.name}`}>
                <TableCell>{file.name}</TableCell>
                <TableCell className="text-right tabular-nums">{file.rows.length}</TableCell>
                <TableCell className="text-right tabular-nums">{file.unparseable.length}</TableCell>
                <TableCell className="whitespace-normal text-destructive">{file.errors.join(' ')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {hasFileErrors && (
        <p role="alert" className="text-sm text-destructive">
          Pick the files again without the ones that have a problem.
        </p>
      )}
      {rowCount > maxImportRows && (
        <p role="alert" className="text-sm text-destructive">
          One import holds at most {maxImportRows.toLocaleString()} rows; these files have{' '}
          {rowCount.toLocaleString()}. Import them in smaller groups.
        </p>
      )}
      <div className="flex justify-end">
        <Button disabled={!canContinue || hasFileErrors || rowCount === 0 || rowCount > maxImportRows} onClick={onNext}>
          Next
        </Button>
      </div>
    </div>
  );
}
