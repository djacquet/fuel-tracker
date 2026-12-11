import { z } from 'zod';
import { vehicleTypeSchema, type Vehicle, type VehicleMapping } from '@/lib/api';

export const newVehicle = 'new';

export const choicesSchema = z.object({
  vehicles: z.array(
    z.object({
      name: z.string(),
      target: z.string().min(1),
      type: vehicleTypeSchema,
    }),
  ),
});

export type ChoicesForm = z.infer<typeof choicesSchema>;

export type VehicleChoice = ChoicesForm['vehicles'][number];

/** Keeps earlier choices; otherwise maps a name to the garage vehicle with that exact name, as the API does. */
export function defaultChoices(names: string[], existing: Vehicle[], earlier: VehicleChoice[]): VehicleChoice[] {
  return names.map(
    (name) =>
      earlier.find((choice) => choice.name === name) ?? {
        name,
        target: String(existing.find((vehicle) => vehicle.name === name)?.id ?? newVehicle),
        type: 'car',
      },
  );
}

export function toMapping(choice: VehicleChoice): VehicleMapping {
  return choice.target === newVehicle
    ? { name: choice.name, vehicleId: null, type: choice.type }
    : { name: choice.name, vehicleId: Number(choice.target), type: null };
}
