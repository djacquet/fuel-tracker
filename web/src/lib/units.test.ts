import { afterEach, describe, expect, it } from 'vitest';
import { readUnits, saveUnits, toCostPerDistance, toEconomy, toPricePerVolume, toVolume } from '@/lib/units';

afterEach(() => {
  localStorage.clear();
});

describe('units', () => {
  it('leaves US values alone', () => {
    expect([toVolume(10, 'us'), toEconomy(30, 'us'), toCostPerDistance(0.1, 'us')]).toEqual([10, 30, 0.1]);
  });

  it('converts to metric', () => {
    expect(toVolume(10, 'metric')).toBeCloseTo(37.854, 3);
    expect(toEconomy(30, 'metric')).toBeCloseTo(7.84, 2);
    expect(toCostPerDistance(0.1, 'metric')).toBeCloseTo(0.0621, 4);
    expect(toPricePerVolume(3.79, 'metric')).toBeCloseTo(1.0012, 4);
    expect(toPricePerVolume(3.79, 'us')).toBe(3.79);
  });

  it('remembers the choice and falls back to US', () => {
    expect(readUnits()).toBe('us');
    saveUnits('metric');
    expect(readUnits()).toBe('metric');
    localStorage.setItem('units', 'furlongs');
    expect(readUnits()).toBe('us');
  });
});
