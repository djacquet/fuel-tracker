import { describe, expect, it } from 'vitest';
import { tanksByFillup } from '@/dashboard/metrics';
import { priceVsMpgPoints } from '@/dashboard/priceVsMpg';
import { makeFillup } from '@/test/fillup';

describe('priceVsMpgPoints', () => {
  it('pairs each tank with the price paid at the full fill-up that started it', () => {
    const all = [
      makeFillup({ id: 1, date: '2024-01-01', odometer: 1000, pricePerGallon: 3 }),
      makeFillup({ id: 2, date: '2024-01-10', gallons: 2, mpg: 50, odometer: 1100, pricePerGallon: 4 }),
      makeFillup({ id: 3, date: '2024-01-15', gallons: 1, isFull: false, odometer: 1150, pricePerGallon: 9 }),
      makeFillup({ id: 4, date: '2024-01-20', gallons: 3, mpg: 50, odometer: 1300, pricePerGallon: 5 }),
    ];

    expect(priceVsMpgPoints(all, all, tanksByFillup(all))).toEqual([
      { date: '2024-01-10', fillupId: 2, mpg: 50, price: 3, vehicleId: 1 },
      // The partial's gallons roll into the tank, and its price doesn't count.
      { date: '2024-01-20', fillupId: 4, mpg: 50, price: 4, vehicleId: 1 },
    ]);
  });

  it('takes the starting price from outside the shown fill-ups, and restarts after a missed fill-up', () => {
    const all = [
      makeFillup({ id: 1, date: '2023-12-20', odometer: 1000, pricePerGallon: 3 }),
      makeFillup({ id: 2, date: '2024-01-10', mpg: 50, odometer: 1100, pricePerGallon: 4 }),
      makeFillup({ id: 3, date: '2024-01-20', missedPrevious: true, mpg: null, odometer: 1400, pricePerGallon: 5 }),
      makeFillup({ id: 4, date: '2024-02-01', mpg: 50, odometer: 1500, pricePerGallon: 6 }),
    ];
    const shown = all.filter((fillup) => fillup.date >= '2024-01-01');

    expect(priceVsMpgPoints(shown, all, tanksByFillup(all)).map((point) => [point.fillupId, point.price])).toEqual([
      [2, 3],
      [4, 5],
    ]);
  });
});
