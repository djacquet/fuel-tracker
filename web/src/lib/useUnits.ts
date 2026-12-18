import { useState } from 'react';
import { readUnits, saveUnits, type Units } from '@/lib/units';

/** The stored unit choice, and a setter that remembers a change. */
export function useUnits(): [Units, (units: Units) => void] {
  const [units, setUnits] = useState<Units>(readUnits);

  function changeUnits(next: Units): void {
    saveUnits(next);
    setUnits(next);
  }

  return [units, changeUnits];
}
