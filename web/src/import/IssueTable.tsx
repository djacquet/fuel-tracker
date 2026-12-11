import type { JSX } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export interface Issue {
  file: string | null;
  rowNumber: number;
  vehicle: string;
  reasons: string[];
}

interface IssueTableProps {
  description?: string;
  issues: Issue[];
  title: string;
}

export function IssueTable({ description, issues, title }: IssueTableProps): JSX.Element | null {
  if (issues.length === 0) {
    return null;
  }

  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="font-medium">
        {title} ({issues.length})
      </h3>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>File</TableHead>
            <TableHead className="text-right">Row</TableHead>
            <TableHead>Vehicle</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {issues.map((issue) => (
            <TableRow key={`${issue.file ?? ''}:${issue.rowNumber}`}>
              <TableCell>{issue.file ?? '—'}</TableCell>
              <TableCell className="text-right tabular-nums">{issue.rowNumber}</TableCell>
              <TableCell>{issue.vehicle || '—'}</TableCell>
              <TableCell className="whitespace-normal">{issue.reasons.join(' ')}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
