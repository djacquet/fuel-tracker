import { useId, useState, type JSX } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { stationName, topStations } from '@/dashboard/charts';
import type { Station } from '@/lib/api';
import { useMergeStation, useUpdateStation } from '@/lib/queries';

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

interface EditStationDialogProps {
  onClose: () => void;
  /** The station to edit; null closes the dialog. */
  station: Station | null;
}

export function EditStationDialog({ onClose, station }: EditStationDialogProps): JSX.Element {
  return (
    <Dialog open={station !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit station</DialogTitle>
          <DialogDescription>{station?.name}</DialogDescription>
        </DialogHeader>
        {station && <EditStationForm onDone={onClose} station={station} />}
      </DialogContent>
    </Dialog>
  );
}

function EditStationForm({ onDone, station }: { onDone: () => void; station: Station }): JSX.Element {
  const id = useId();
  const update = useUpdateStation();
  const [nickname, setNickname] = useState(station.nickname ?? '');
  const [isDesignated, setIsDesignated] = useState(station.isDesignated);

  async function save(): Promise<void> {
    try {
      await update.mutateAsync({ changes: { isDesignated, nickname: nickname.trim() }, id: station.id });
      onDone();
    } catch {
      // The error shows below from the mutation's state.
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-nickname`}>Nickname</Label>
        <Input
          id={`${id}-nickname`}
          aria-describedby={`${id}-nickname-hint`}
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
        />
        <p id={`${id}-nickname-hint`} className="text-xs text-muted-foreground">
          Shown instead of the GasBuddy name. Leave it empty to use the GasBuddy name.
        </p>
      </div>
      <div className="grid gap-1.5">
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-designated`}
            aria-describedby={`${id}-designated-hint`}
            checked={isDesignated}
            onCheckedChange={(checked) => setIsDesignated(checked === true)}
          />
          <Label htmlFor={`${id}-designated`}>Designated station</Label>
        </div>
        <p id={`${id}-designated-hint`} className="text-xs text-muted-foreground">
          The station charts name your designated stations, up to {topStations}, and put the rest under Other.
        </p>
      </div>
      {update.isError && (
        <p role="alert" className="text-sm text-destructive">
          {update.error.message}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={update.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

interface MergeStationDialogProps {
  /** Fill-ups at the station being merged. */
  fillups: number;
  onClose: () => void;
  /** The station to merge into another; null closes the dialog. */
  station: Station | null;
  stations: Station[];
}

export function MergeStationDialog({ fillups, onClose, station, stations }: MergeStationDialogProps): JSX.Element {
  return (
    <Dialog open={station !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Merge station</DialogTitle>
          <DialogDescription>
            {station && `${stationName(station, station.id)} has ${fillups === 1 ? '1 fill-up' : `${fillups} fill-ups`}. `}
            They move to the station you pick, and this one leaves the list. Later imports of its GasBuddy station
            land on the one you pick too.
          </DialogDescription>
        </DialogHeader>
        {station && <MergeStationForm onDone={onClose} station={station} stations={stations} />}
      </DialogContent>
    </Dialog>
  );
}

interface MergeStationFormProps {
  onDone: () => void;
  station: Station;
  stations: Station[];
}

function MergeStationForm({ onDone, station, stations }: MergeStationFormProps): JSX.Element {
  const id = useId();
  const merge = useMergeStation();
  const [target, setTarget] = useState('');
  const options = stations
    .filter((other) => other.id !== station.id)
    .map((other) => ({
      id: other.id,
      label: [stationName(other, other.id), other.address ?? other.city].filter(Boolean).join(' · '),
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label));

  async function confirm(): Promise<void> {
    try {
      await merge.mutateAsync({ id: station.id, intoStationId: Number(target) });
      onDone();
    } catch {
      // The error shows below from the mutation's state.
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void confirm();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-target`}>Merge into</Label>
        <select
          id={`${id}-target`}
          className={selectClass}
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          <option value="">Choose a station</option>
          {options.map((option) => (
            <option key={option.id} value={String(option.id)}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {merge.isError && (
        <p role="alert" className="text-sm text-destructive">
          {merge.error.message}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button
          type="submit"
          variant="destructive"
          className="disabled:bg-muted disabled:text-muted-foreground dark:disabled:bg-muted"
          disabled={target === '' || merge.isPending}
        >
          Merge
        </Button>
      </DialogFooter>
    </form>
  );
}
