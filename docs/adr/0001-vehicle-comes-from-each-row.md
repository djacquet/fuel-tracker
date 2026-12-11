# 1. The vehicle comes from each CSV row

Date: 2026-12-11 · Status: Accepted

## Context

The design's import pipeline says "pick the vehicle each file belongs to", but GasBuddy's export names
the vehicle on every row, and one file can hold several vehicles.

## Decision

The importer reads the vehicle from the `Vehicle` column. A name the user has not seen before creates a
vehicle, with year, make and model parsed from names like "2019 Honda NC750X". The request carries an
optional mapping per name: `vehicleId` joins the rows to an existing vehicle (for a renamed vehicle), and
`type` sets car or motorcycle for a new one. A new vehicle with no mapping is a car.

## Consequences

- A multi-vehicle export imports in one step.
- The wizard needs one extra step: list the vehicles found and let the user set types or map names.
- A mapping to a vehicle id the caller doesn't own rejects those rows.
