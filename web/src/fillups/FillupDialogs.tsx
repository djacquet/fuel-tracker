import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type JSX } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
import { stationName } from '@/dashboard/charts';
import { localToday } from '@/dashboard/filters';
import { formatDay } from '@/dashboard/format';
import {
  fillupFormSchema,
  formValues,
  isServerField,
  toInput,
  type FillupFormValues,
} from '@/fillups/fillupForm';
import { ApiError, type Fillup, type Station, type Vehicle } from '@/lib/api';
import { useDeleteFillup, useSaveFillup } from '@/lib/queries';

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40';

interface FillupDialogProps {
  /** The fill-up to edit, or null to add one. */
  fillup: Fillup | null;
  fuelTypes: string[];
  onOpenChange: (open: boolean) => void;
  open: boolean;
  stations: Station[];
  /** Preselects the vehicle when adding. */
  vehicleId: number | null;
  vehicles: Vehicle[];
}

export function FillupDialog({ fillup, onOpenChange, open, ...props }: FillupDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{fillup ? 'Edit fill-up' : 'Add fill-up'}</DialogTitle>
          <DialogDescription>Amounts are in US gallons and dollars, as GasBuddy records them.</DialogDescription>
        </DialogHeader>
        <FillupForm fillup={fillup} onDone={() => onOpenChange(false)} {...props} />
      </DialogContent>
    </Dialog>
  );
}

interface FillupFormProps extends Omit<FillupDialogProps, 'onOpenChange' | 'open'> {
  onDone: () => void;
}

function FillupForm({ fillup, fuelTypes, onDone, stations, vehicleId, vehicles }: FillupFormProps): JSX.Element {
  const [today] = useState(localToday);
  const id = useId();
  const save = useSaveFillup();
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setError,
  } = useForm<FillupFormValues>({
    defaultValues: formValues(fillup, vehicleId, today),
    resolver: zodResolver(fillupFormSchema(today)),
  });
  const vehicleName = vehicles.find((vehicle) => vehicle.id === fillup?.vehicleId)?.name;
  const stationOptions = stations
    .map((station) => ({ id: station.id, label: stationName(station, station.id) }))
    .toSorted((a, b) => a.label.localeCompare(b.label));

  async function submit(values: FillupFormValues): Promise<void> {
    try {
      await save.mutateAsync({ id: fillup?.id ?? null, input: toInput(values), vehicleId: Number(values.vehicleId) });
      onDone();
    } catch (error) {
      const fieldErrors = error instanceof ApiError ? Object.entries(error.fieldErrors) : [];
      const unmatched = fieldErrors.filter(([field]) => !isServerField(field));
      for (const [field, messages] of fieldErrors) {
        if (isServerField(field)) {
          setError(field, { message: messages.join(' ') });
        }
      }

      if (fieldErrors.length === 0 || unmatched.length > 0) {
        setError('root', {
          message:
            unmatched.length > 0
              ? unmatched.flatMap(([, messages]) => messages).join(' ')
              : error instanceof Error
                ? error.message
                : 'Could not save the fill-up.',
        });
      }
    }
  }

  function field(name: keyof FillupFormValues): { 'aria-describedby'?: string; 'aria-invalid': boolean; id: string } {
    const invalid = errors[name] !== undefined;
    return { 'aria-invalid': invalid, id: `${id}-${name}`, ...(invalid && { 'aria-describedby': `${id}-${name}-error` }) };
  }

  function error(name: keyof FillupFormValues): JSX.Element | null {
    const message = errors[name]?.message;
    return message ? (
      <p id={`${id}-${name}-error`} className="text-xs text-destructive">
        {message}
      </p>
    ) : null;
  }

  return (
    <form noValidate className="grid gap-4" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          {fillup ? (
            <p className="text-sm">
              <span className="font-medium">Vehicle</span> {vehicleName ?? `Vehicle ${fillup.vehicleId}`}
            </p>
          ) : (
            <>
              <Label htmlFor={`${id}-vehicleId`}>Vehicle</Label>
              <select className={selectClass} {...field('vehicleId')} {...register('vehicleId')}>
                <option value="">Choose a vehicle</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={String(vehicle.id)}>
                    {vehicle.name}
                  </option>
                ))}
              </select>
            </>
          )}
          {error('vehicleId')}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-date`}>Date</Label>
          <Input type="date" max={today} {...field('date')} {...register('date')} />
          {error('date')}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-odometer`}>Odometer</Label>
          <Input type="number" inputMode="numeric" min={1} step={1} {...field('odometer')} {...register('odometer')} />
          {error('odometer')}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-gallons`}>Gallons</Label>
          <Input type="number" inputMode="decimal" min={0} step="any" {...field('gallons')} {...register('gallons')} />
          {error('gallons')}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-pricePerGallon`}>Price per gallon</Label>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            {...field('pricePerGallon')}
            {...register('pricePerGallon')}
          />
          {error('pricePerGallon')}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-totalCost`}>Total cost</Label>
          <Input type="number" inputMode="decimal" min={0} step="any" {...field('totalCost')} {...register('totalCost')} />
          {error('totalCost')}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-fuelType`}>Fuel type</Label>
          <Input list={`${id}-fuel-types`} {...field('fuelType')} {...register('fuelType')} />
          <datalist id={`${id}-fuel-types`}>
            {fuelTypes.map((fuelType) => (
              <option key={fuelType} value={fuelType} />
            ))}
          </datalist>
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-stationId`}>Station</Label>
          <select className={selectClass} {...field('stationId')} {...register('stationId')}>
            <option value="">None</option>
            {stationOptions.map((option) => (
              <option key={option.id} value={String(option.id)}>
                {option.label}
              </option>
            ))}
          </select>
          {error('stationId')}
        </div>
        <Controller
          control={control}
          name="isFull"
          render={({ field: { onChange, value } }) => (
            <div className="flex items-center gap-2">
              <Checkbox id={`${id}-isFull`} checked={value} onCheckedChange={(checked) => onChange(checked === true)} />
              <Label htmlFor={`${id}-isFull`}>Full tank</Label>
            </div>
          )}
        />
        <Controller
          control={control}
          name="missedPrevious"
          render={({ field: { onChange, value } }) => (
            <div className="flex items-center gap-2">
              <Checkbox
                id={`${id}-missedPrevious`}
                checked={value}
                onCheckedChange={(checked) => onChange(checked === true)}
              />
              <Label htmlFor={`${id}-missedPrevious`}>Missed the fill-up before</Label>
            </div>
          )}
        />
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-notes`}>Notes</Label>
          <Input {...field('notes')} {...register('notes')} />
        </div>
      </div>
      {errors.root?.message && (
        <p role="alert" className="text-sm text-destructive">
          {errors.root.message}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={isSubmitting}>
          {fillup ? 'Save' : 'Add'}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface DeleteFillupDialogProps {
  /** The fill-up to delete; null closes the dialog. */
  fillup: Fillup | null;
  onClose: () => void;
  vehicleName: string;
}

export function DeleteFillupDialog({ fillup, onClose, vehicleName }: DeleteFillupDialogProps): JSX.Element {
  const remove = useDeleteFillup();

  async function confirm(id: number): Promise<void> {
    try {
      await remove.mutateAsync(id);
      onClose();
    } catch {
      // The error shows in the dialog from the mutation's state.
    }
  }

  return (
    <Dialog
      open={fillup !== null}
      onOpenChange={(open) => {
        if (!open) {
          remove.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete fill-up?</DialogTitle>
          <DialogDescription>
            {fillup && `${vehicleName}, ${formatDay(fillup.date)} at ${fillup.odometer}. `}
            MPG for the fill-ups around it is worked out again.
          </DialogDescription>
        </DialogHeader>
        {remove.isError && (
          <p role="alert" className="text-sm text-destructive">
            {remove.error.message}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => fillup && void confirm(fillup.id)}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
