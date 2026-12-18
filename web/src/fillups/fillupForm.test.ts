import { describe, expect, it } from 'vitest';
import { fillupFormSchema, formValues, toInput } from '@/fillups/fillupForm';
import { makeFillup } from '@/test/fillup';

const today = '2024-06-15';

describe('fillup form', () => {
  it('starts a new fill-up today, full, with the vehicle chosen', () => {
    expect(formValues(null, 2, today)).toMatchObject({ date: today, isFull: true, vehicleId: '2', gallons: '' });
  });

  it('round-trips a fill-up into a request body, blank text as null', () => {
    const fillup = makeFillup({ fuelType: 'Regular', notes: null, stationId: 10 });
    const values = { ...formValues(fillup, null, today), notes: '  ' };

    expect(toInput(values)).toEqual({
      date: '2024-01-01',
      fuelType: 'Regular',
      gallons: 2,
      isFull: true,
      missedPrevious: false,
      notes: null,
      odometer: 1000,
      pricePerGallon: 4,
      stationId: 10,
      totalCost: 8,
    });
  });

  it('rejects empty and non-positive amounts, a fractional odometer and a future date', () => {
    const result = fillupFormSchema(today).safeParse({
      ...formValues(null, 1, today),
      date: '2024-06-16',
      gallons: '0',
      odometer: '12.5',
      pricePerGallon: '',
      totalCost: '-1',
    });

    expect(result.success).toBe(false);
    const fields = result.error?.issues.map((issue) => issue.path.join('.')).toSorted();
    expect(fields).toEqual(['date', 'gallons', 'odometer', 'pricePerGallon', 'totalCost']);
  });

  it('requires a vehicle when adding', () => {
    const result = fillupFormSchema(today).safeParse({
      ...formValues(null, null, today),
      gallons: '2',
      odometer: '100',
      pricePerGallon: '4',
      totalCost: '8',
    });

    expect(result.error?.issues.map((issue) => issue.message)).toEqual(['Choose a vehicle.']);
  });
});
