# 7. Derived demo vehicles

Date: 2026-12-17 · Status: Accepted

## Context

The design asks for a demo garage of a commuter car, a truck or SUV, and a motorcycle, built from real
logs (ADR 0004). The available exports are one car (2010 Honda Insight, 47 fill-ups), a 2004-2008
motorcycle, and the NC750X sample. There is no truck or SUV log.

## Decision

- The two cars in the demo are generated from the Insight's log by `db/anonymize.ps1`, listed under
  `derived` in `db/raw/anonymize.json`:
  - 2019 Toyota RAV4 LE AWD: 25 MPG, 15.9 gal tank, 350-490 mi full-tank range, 15,000 mi/yr.
  - 2024 Ford F-150 XLT 5.0L: 19 MPG, 36 gal tank, 610-860 mi full-tank range, 18,000 mi/yr.
- Fill-up dates follow the yearly mileage, gallons are 50-95% of the tank, and every fill-up is full.
- Each tank's MPG is the Insight's MPG relative to its median, scaled to the target and kept inside the
  full-tank range. Price and station come from the Insight fill-up nearest in date.
- A fixed seed makes every run produce the same rows, so agent evals have stable answers.
- The Insight and the 1991 CBR600 are marked `skip` and do not appear in the demo. The NC750X stays as is.
- An integration test seeds the committed `db/demo` and checks three MPG bands and no MPG mismatches.

## Consequences

- Price trends and seasonal MPG swings are real; the cars' gallons, distances and dates are made up.
- The F-150 is stored as a `car`; there is no truck vehicle type.
- Changing the seed or the specs rewrites the demo garage; reseed with `seed-demo` afterwards.
