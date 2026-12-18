import { describe, expect, it } from 'vitest';
import { stationStats } from '@/dashboard/stations';
import { makeFillup } from '@/test/fillup';

describe('stationStats', () => {
  it('counts visits, weights the price by gallons and keeps the last visit', () => {
    const stats = stationStats([
      makeFillup({ id: 1, date: '2024-03-01', gallons: 9, pricePerGallon: 3, stationId: 10 }),
      makeFillup({ id: 2, date: '2024-05-01', gallons: 1, pricePerGallon: 4, stationId: 10 }),
      makeFillup({ id: 3, date: '2024-04-01', gallons: 2, pricePerGallon: 5, stationId: 11 }),
      makeFillup({ id: 4, date: '2024-06-01', gallons: 5, stationId: null }),
    ]);

    expect(stats.get(10)).toEqual({ averagePrice: 3.1, fillups: 2, gallons: 10, lastVisit: '2024-05-01' });
    expect(stats.get(11)).toEqual({ averagePrice: 5, fillups: 1, gallons: 2, lastVisit: '2024-04-01' });
    expect(stats.size).toBe(2);
  });
});
