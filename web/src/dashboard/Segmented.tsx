import type { JSX } from 'react';

const segmentClass =
  'relative flex h-6 cursor-pointer items-center rounded-md px-2 text-xs text-muted-foreground not-has-checked:hover:text-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50';

interface SegmentedProps<T extends string> {
  label: string;
  name: string;
  onChange: (value: T) => void;
  options: readonly { label: string; value: T }[];
  value: T;
}

export function Segmented<T extends string>({ label, name, onChange, options, value }: SegmentedProps<T>): JSX.Element {
  return (
    <fieldset className="inline-flex rounded-lg border p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={segmentClass}>
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
