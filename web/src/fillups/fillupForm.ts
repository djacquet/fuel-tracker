import { z } from 'zod';
import type { Fillup, FillupInput } from '@/lib/api';

/** Field names the API uses in a 400 ValidationProblem, which the form shows on its own fields. */
export const serverFields = ['date', 'odometer', 'gallons', 'pricePerGallon', 'totalCost', 'vehicleId', 'stationId'] as const;

export type ServerField = (typeof serverFields)[number];

function positive(label: string): z.ZodString {
  return z
    .string()
    .trim()
    .refine((value) => value !== '' && Number.isFinite(Number(value)) && Number(value) > 0, {
      error: `${label} must be greater than 0.`,
    });
}

/** Number fields stay text in the form and become numbers in toInput, so an empty field is not 0. */
const formSchema = z.object({
  date: z.iso.date({ error: 'Enter a date.' }),
  fuelType: z.string(),
  gallons: positive('Gallons'),
  isFull: z.boolean(),
  missedPrevious: z.boolean(),
  notes: z.string(),
  odometer: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && Number(value) > 0, {
      error: 'Odometer must be a whole number greater than 0.',
    }),
  pricePerGallon: positive('Price per gallon'),
  stationId: z.string(),
  totalCost: positive('Total cost'),
  vehicleId: z.string().min(1, { error: 'Choose a vehicle.' }),
});

export type FillupFormValues = z.infer<typeof formSchema>;

export function fillupFormSchema(today: string): z.ZodType<FillupFormValues, FillupFormValues> {
  return formSchema.refine((values) => values.date <= today, {
    error: "The date can't be in the future.",
    path: ['date'],
  });
}

/** The form's starting values: the fill-up being edited, or a blank full fill-up dated today. */
export function formValues(fillup: Fillup | null, vehicleId: number | null, today: string): FillupFormValues {
  if (!fillup) {
    return {
      date: today,
      fuelType: '',
      gallons: '',
      isFull: true,
      missedPrevious: false,
      notes: '',
      odometer: '',
      pricePerGallon: '',
      stationId: '',
      totalCost: '',
      vehicleId: vehicleId === null ? '' : String(vehicleId),
    };
  }

  return {
    date: fillup.date,
    fuelType: fillup.fuelType ?? '',
    gallons: String(fillup.gallons),
    isFull: fillup.isFull,
    missedPrevious: fillup.missedPrevious,
    notes: fillup.notes ?? '',
    odometer: String(fillup.odometer),
    pricePerGallon: String(fillup.pricePerGallon),
    stationId: fillup.stationId === null ? '' : String(fillup.stationId),
    totalCost: String(fillup.totalCost),
    vehicleId: String(fillup.vehicleId),
  };
}

/** The request body; blank text becomes null. */
export function toInput(values: FillupFormValues): FillupInput {
  return {
    date: values.date,
    fuelType: values.fuelType.trim() || null,
    gallons: Number(values.gallons),
    isFull: values.isFull,
    missedPrevious: values.missedPrevious,
    notes: values.notes.trim() || null,
    odometer: Number(values.odometer),
    pricePerGallon: Number(values.pricePerGallon),
    stationId: values.stationId === '' ? null : Number(values.stationId),
    totalCost: Number(values.totalCost),
  };
}

export function isServerField(field: string): field is ServerField {
  return serverFields.some((known) => known === field);
}
