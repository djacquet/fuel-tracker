# 5. Import rules

Date: 2026-12-11 · Status: Accepted

## Context

GasBuddy exports one year at a time, so users import overlapping files in any order. The design gives
the MPG rule and the validations, but not what happens to bad or repeated rows.

## Decision

- **Partial success.** Rows that fail validation are rejected with reasons, and the rest are imported in
  one transaction.
- **Duplicates are skipped.** A row with the same vehicle, date and odometer as a stored fill-up, or as an
  earlier row in the same import, is reported as a duplicate, not as an error.
- **Odometer order.** Odometer readings must increase with date. The importer keeps the largest set of
  incoming rows that reads in order alongside the stored fill-ups, and rejects the rest, so a single
  mistyped odometer rejects only its own row. Stored fill-ups always win. Between equally large sets, the
  one with the smallest odometer range wins, then the earliest. The browser's preview uses the same rule.
- **Recompute per vehicle.** After each import, derived fields are recomputed over each affected vehicle's
  whole history, so an earlier year imported later still links up.
- **`missed_previous` is false on import.** GasBuddy writes `missingPrevious` after partial fill-ups too,
  so treating it as a missed fill-up would break the partial-rollover rule. Missed fill-ups are set by hand
  (milestone 4) or proposed by the auditor (milestone 7).
- **Mismatch tolerance is 1%.** `mpg_mismatch` is set when our MPG and GasBuddy's differ by more than 1%.
  On the sample file the largest difference is 0.24%, which comes from GasBuddy rounding the odometer.
- **Units.** Liters are converted to gallons, and unit prices to price per gallon. Only USD is accepted.
  Odometers are stored as whole miles.

## Consequences

- Re-importing a year is safe and changes nothing.
- An odometer typo shows up as a rejected row with its neighbors' readings, ready to fix and import again.
