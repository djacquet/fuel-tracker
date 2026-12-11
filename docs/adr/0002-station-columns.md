# 2. Station columns

Date: 2026-12-11 · Status: Accepted

## Context

GasBuddy exports a station name, link, address, city, state and country on every row. The app may not
need all of them, but the stations screen and the import auditor's "same station, three spellings" check
need enough to tell stations apart.

## Decision

Store the design's `stations` columns: `gasbuddy_station_id` (the number at the end of the Station Link),
`name`, `address`, `city` and `state`. `brand`, `lat`, `lng` and `nickname` are nullable and unused for now.
`Country` is read but not stored, since only USD imports are accepted.

Stations match on `(user_id, gasbuddy_station_id)`. A row without a link matches on name, address, city
and state.

## Consequences

- The importer accepts any file with all 19 columns, and needs only the 10 it requires.
- The demo data blanks addresses and cities (see `db/anonymize.ps1`).
