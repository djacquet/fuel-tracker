# 4. Demo data from anonymized exports

Date: 2026-12-11 · Status: Accepted

## Context

The design calls for a demo garage built from real logs, with names, stations and dates shifted, rather
than invented numbers. Raw exports must never be committed.

## Decision

- Raw GasBuddy exports and the anonymizer settings live in `db/raw/`, which is gitignored.
- `db/anonymize.ps1` writes `db/demo/demo-fillups.csv` and `db/demo/demo.json`. It shifts dates, renames
  vehicles, replaces station links with made-up ids, and blanks addresses, cities and notes. Prices,
  gallons, odometers and fuel economy stay as they are.
- `dotnet run --project src/FuelTracker.Api -- seed-demo` replaces the demo garage with `db/demo`. It runs
  the rows through the same `ImportService` as user imports, in one transaction, and fails without
  changing anything if any row is rejected or duplicated.

## Consequences

- The demo charts show real price and MPG patterns.
- Until more exports arrive, the demo garage holds only the motorcycle from the sample file.
  ADR 0007 adds two cars derived from a real log.
