import type { JSX } from 'react';
import type { Filters } from '@/dashboard/filters';
import type { Vehicle } from '@/lib/api';
import type { Units } from '@/lib/units';

const controlClass =
  'h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive';
const pillClass =
  'relative flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-sm text-muted-foreground not-has-checked:hover:text-foreground has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50';
const segmentClass =
  'relative flex h-7 cursor-pointer items-center rounded-md px-2.5 text-sm text-muted-foreground not-has-checked:hover:text-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50';

const unitOptions = [
  { label: 'US', value: 'us' },
  { label: 'Metric', value: 'metric' },
] as const;

interface FilterBarProps {
  filters: Filters;
  onFiltersChange: (filters: Filters) => void;
  onUnitsChange: (units: Units) => void;
  units: Units;
  vehicles: Vehicle[];
  years: string[];
}

export function FilterBar({
  filters,
  onFiltersChange,
  onUnitsChange,
  units,
  vehicles,
  years,
}: FilterBarProps): JSX.Element {
  const { from, range, to, vehicleIds } = filters;
  const isBackwards = from !== null && to !== null && from > to;
  const yearOptions = /^\d{4}$/.test(range) && !years.includes(range) ? [range, ...years] : years;

  function toggleVehicle(id: number): void {
    onFiltersChange({
      ...filters,
      vehicleIds: vehicleIds.includes(id) ? vehicleIds.filter((other) => other !== id) : [...vehicleIds, id],
    });
  }

  return (
    <section aria-label="Filters" className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Date range"
          className={controlClass}
          value={range}
          onChange={(event) => onFiltersChange({ ...filters, from: null, range: event.target.value, to: null })}
        >
          <option value="all">All time</option>
          <option value="12m">Last 12 months</option>
          {yearOptions.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
          <option value="custom">Custom range</option>
        </select>
        {range === 'custom' && (
          <>
            <input
              type="date"
              aria-label="From"
              aria-invalid={isBackwards}
              className={controlClass}
              value={from ?? ''}
              onChange={(event) => onFiltersChange({ ...filters, from: event.target.value || null })}
            />
            <span aria-hidden className="text-sm text-muted-foreground">
              to
            </span>
            <input
              type="date"
              aria-label="To"
              aria-invalid={isBackwards}
              className={controlClass}
              value={to ?? ''}
              onChange={(event) => onFiltersChange({ ...filters, to: event.target.value || null })}
            />
            {isBackwards && (
              <p role="alert" className="text-sm text-destructive">
                The start date is after the end date.
              </p>
            )}
          </>
        )}
      </div>
      {vehicles.length > 1 && (
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">Vehicles</legend>
          <label className={pillClass}>
            <input
              type="checkbox"
              className="sr-only"
              checked={vehicleIds.length === 0}
              onChange={() => onFiltersChange({ ...filters, vehicleIds: [] })}
            />
            All vehicles
          </label>
          {vehicles.map((vehicle) => (
            <label key={vehicle.id} className={pillClass}>
              <input
                type="checkbox"
                className="sr-only"
                checked={vehicleIds.includes(vehicle.id)}
                onChange={() => toggleVehicle(vehicle.id)}
              />
              {vehicle.name}
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="inline-flex rounded-lg border p-0.5 sm:ml-auto">
        <legend className="sr-only">Units</legend>
        {unitOptions.map(({ label, value }) => (
          <label key={value} className={segmentClass}>
            <input
              type="radio"
              name="units"
              className="sr-only"
              checked={units === value}
              onChange={() => onUnitsChange(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
    </section>
  );
}
