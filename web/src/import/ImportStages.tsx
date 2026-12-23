import { Check, Circle, X } from 'lucide-react';
import type { JSX } from 'react';
import type { ImportProgress, ImportStage } from '@/realtime/events';

function plural(count: number | undefined, word: string): string {
  const n = count ?? 0;
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function describe(stage: ImportStage, event: ImportProgress | undefined): string {
  switch (stage) {
    case 'received':
      return event ? `Received ${plural(event.rows, 'row')}` : 'Received';
    case 'validated':
      return event ? `Validated: ${event.valid ?? 0} valid, ${event.rejected ?? 0} rejected` : 'Validated';
    case 'saved':
      return event ? `Saved: ${event.inserted ?? 0} new, ${plural(event.duplicates, 'duplicate')}` : 'Saved';
    case 'finished':
      return 'Finished';
    case 'failed':
      return 'Failed';
  }
}

const shownStages: ImportStage[] = ['received', 'validated', 'saved', 'finished'];

/** The server's progress for one import, from its real-time events. */
export function ImportStages({ events }: { events: ImportProgress[] }): JSX.Element {
  const failed = events.some((event) => event.stage === 'failed');
  const stages = failed ? [...shownStages.filter((s) => events.some((e) => e.stage === s)), 'failed' as const] : shownStages;

  return (
    <ol aria-label="Import progress" className="flex flex-col gap-1 text-sm">
      {stages.map((stage) => {
        const event = events.find((e) => e.stage === stage);
        return (
          <li key={stage} className={`flex items-center gap-2 ${event ? '' : 'text-muted-foreground'}`}>
            {stage === 'failed' ? (
              <X aria-hidden className="size-4 text-destructive" />
            ) : event ? (
              <Check aria-hidden className="size-4 text-primary" />
            ) : (
              <Circle aria-hidden className="size-4" />
            )}
            {describe(stage, event)}
          </li>
        );
      })}
    </ol>
  );
}
