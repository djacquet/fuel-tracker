import { zodResolver } from '@hookform/resolvers/zod';
import type { JSX } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  choicesSchema,
  newVehicle,
  type ChoicesForm,
  type VehicleChoice,
} from '@/import/vehicleChoices';
import type { Vehicle } from '@/lib/api';

const selectClass = 'h-8 rounded-lg border border-input bg-background px-2 text-sm';

interface VehiclesStepProps {
  choices: VehicleChoice[];
  existing: Vehicle[];
  onBack: (choices: VehicleChoice[]) => void;
  onNext: (choices: VehicleChoice[]) => void;
}

export function VehiclesStep({ choices, existing, onBack, onNext }: VehiclesStepProps): JSX.Element {
  const { control, getValues, handleSubmit, register } = useForm<ChoicesForm>({
    defaultValues: { vehicles: choices },
    resolver: zodResolver(choicesSchema),
  });
  const { fields } = useFieldArray({ control, name: 'vehicles' });
  const values = useWatch({ control, name: 'vehicles' });

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void handleSubmit((form) => onNext(form.vehicles))(event)}>
      <p className="text-sm text-muted-foreground">
        Choose where each vehicle's fill-ups go. A new vehicle is created on import.
      </p>
      <ul className="flex flex-col gap-3">
        {fields.map((field, index) => (
          <li key={field.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <span className="min-w-48 flex-1 font-medium">{field.name}</span>
            <select aria-label={`Vehicle for ${field.name}`} className={selectClass} {...register(`vehicles.${index}.target`)}>
              <option value={newVehicle}>New vehicle</option>
              {existing.map((vehicle) => (
                <option key={vehicle.id} value={String(vehicle.id)}>
                  {vehicle.name}
                </option>
              ))}
            </select>
            {values[index]?.target === newVehicle && (
              <select aria-label={`Type for ${field.name}`} className={selectClass} {...register(`vehicles.${index}.type`)}>
                <option value="car">Car</option>
                <option value="motorcycle">Motorcycle</option>
              </select>
            )}
          </li>
        ))}
      </ul>
      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={() => onBack(getValues('vehicles'))}>
          Back
        </Button>
        <Button type="submit">Next</Button>
      </div>
    </form>
  );
}
