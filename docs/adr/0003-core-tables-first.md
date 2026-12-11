# 3. Create the core tables first

Date: 2026-12-11 · Status: Accepted

## Context

The design lists seven tables. Milestone 2 uses four of them. `fix_proposals`, `insights` and `agent_runs`
belong to the agent milestones (6 and 7).

## Decision

The `DataModel` migration creates `users`, `vehicles`, `stations` and `fillups`. The agent tables are added
in their own migrations when their shape is known from real use.

`fillups` has one unique index on `(vehicle_id, date, odometer)`: it rejects duplicate fill-ups and also
serves the `(vehicle_id, date)` lookups the design asks for. The derived columns are `mpg`, `miles_driven`,
`cost_per_mile` and `mpg_mismatch`. The demo user is a row seeded by the migration, with `id = 'demo'` and
`is_demo = true`.

## Consequences

- No unused tables to keep in step with the code.
- Milestones 6 and 7 each add a migration.
