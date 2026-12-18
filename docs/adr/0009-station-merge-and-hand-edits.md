# 9. Station merge and hand edits

Date: 2026-12-18 · Status: Accepted

## Context

Milestone 4 lets a signed-in user add, edit and delete fill-ups by hand, and rename, designate and
merge stations. GasBuddy sometimes lists one station under two ids, so merging is how duplicates go
away. Both features meet the importer: a later import of the same GasBuddy file must not undo a merge,
and rows that were edited or deleted by hand have no record of where they came from.

## Decision

- **Merge keeps the row.** Merging station A into B moves A's fill-ups to B and sets
  `stations.merged_into_id` on A. A stays, with its GasBuddy id, so a later import of that id lands
  on B instead of creating A again. Stations already merged into A move to B in the same transaction,
  so `merged_into_id` always points at a visible station. Merged stations are hidden from
  `GET /stations` and cannot be changed or used by a fill-up. Rejected: an alias table (one more table
  for the same lookup), and deleting A (a re-import would bring the duplicate back).
- **Rename sets `nickname`.** The GasBuddy name stays and shows as secondary text. `PATCH` takes
  `nickname` and `isDesignated`; null leaves a field as it is and an empty nickname clears it.
- **Hand edits use the import rules.** Gallons, price and total must be above 0, the date cannot be in
  the future, and the odometer must increase with date against the vehicle's other fill-ups. Values are
  rounded as imports round them, and the currency is USD. Every write recomputes derived fields over
  the vehicle's whole history, because an edit changes its neighbors' MPG too.
- **One writer per vehicle.** Hand edits lock the vehicle row (`FOR UPDATE`) for their transaction,
  and merges lock both station rows in id order, so concurrent writes run one after the other.
- **The vehicle is fixed after create.** Moving a fill-up between vehicles is a delete and an add.
- **Status codes.** 404 for an unknown or another user's id in the path; 400 with the field for an
  unknown id in the body (`vehicleId`, `stationId`, `intoStationId`) and for rule failures; 409 when a
  write collides with a concurrent import on the unique key.

## Consequences

- Re-importing a GasBuddy file brings back a row that was deleted by hand, or one whose date or
  odometer was edited, because the importer matches on vehicle, date and odometer. Accepted for v1;
  a tombstone table of deleted and edited import keys would fix it if it becomes a problem.
- A merge cannot be undone: once A's fill-ups move to B, nothing records which ones were A's.
- Imports do not take the vehicle lock, so an import and a hand edit of the same vehicle at the same
  moment can leave stale MPG until that vehicle's next write. A clash on the same date and odometer
  is a 409.
