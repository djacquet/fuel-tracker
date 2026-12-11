import type { JSX } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { IssueTable } from '@/import/IssueTable';
import type { ImportResult } from '@/lib/api';

interface ResultStepProps {
  onImportMore: () => void;
  result: ImportResult;
}

export function ResultStep({ onImportMore, result }: ResultStepProps): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg border p-4 text-sm">
        <dt className="text-muted-foreground">Fill-ups imported</dt>
        <dd className="tabular-nums">{result.inserted}</dd>
        <dt className="text-muted-foreground">Duplicates skipped</dt>
        <dd className="tabular-nums">{result.duplicates.length}</dd>
        <dt className="text-muted-foreground">Rows rejected</dt>
        <dd className="tabular-nums">{result.rejected.length}</dd>
        <dt className="text-muted-foreground">Vehicles created</dt>
        <dd>{result.vehiclesCreated.length > 0 ? result.vehiclesCreated.join(', ') : 'None'}</dd>
        <dt className="text-muted-foreground">Stations created</dt>
        <dd className="tabular-nums">{result.stationsCreated}</dd>
      </dl>
      <IssueTable title="Rejected" issues={result.rejected} />
      <IssueTable title="Duplicates" issues={result.duplicates} />
      <div className="flex justify-between">
        <Button variant="outline" onClick={onImportMore}>
          Import more files
        </Button>
        <Button asChild>
          <Link to="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
