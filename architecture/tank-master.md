# Tank Master and dependent selections

`tank_nozzle_master` is the read view for active fuel, tank, machine and nozzle
options. The backend supports both the older combined `master_tanks` table
and the existing separate `master_tanks` / `master_nozzles` tables. It detects
the layout when building the view and when writing a tank. No table conversion,
rename or historical data rewrite is needed. Each nozzle has one globally
unique mapping to a tank, fuel and machine. Duplicate nozzle names in separate
storage require review before startup because reading history uses the name
as its identity. A unique index enforces this after validation.

Admins create tanks in IOCL → Tank Master, enter an existing or new fuel,
and add one or more nozzle/machine rows. To add nozzles to an existing tank,
choose it in **Tank setup**; its existing details are filled and locked.
Creation is transactional and serialized with archive/restore, so concurrent
requests cannot create inconsistent details for the same tank.

Fuel-in, testing, single readings and dip use active mappings and validate
them on the server. Fuel and nozzle selections follow the selected tank.
Batch filters follow Fuel → Tank → Machine → Nozzle; changing a parent clears
its dependent filters. Filters never discard pending batch readings.
History filters follow relationships in saved records and keep archived
tanks/fuels accessible.

Archive/restore changes the availability of every nozzle on a tank. In separate
storage it changes only the tank flag, preserving each nozzle's own status.
A fuel remains selectable
while any active tank uses it. Machine selections also come directly from
active tank rows; old machine catalog rows are retained.

## Database checks after reverting code

Reverting source does not reverse SQL already applied. Run `npm run audit:tanks`
to inspect the configured database without running migrations or seeding.
It reports schema gaps, inconsistent tank details, invalid or duplicate
mappings, historical mapping problems, and fuel/machine catalog drift.
Connection settings come from the normal server environment.

Back up the intended database before running `npm run db:migrate`. Migrations
are transactional and idempotent. They reconcile fuel catalog activity and
insert missing catalog rows from tank mappings, preserving tank details,
opening stock, transactions and saved dip liters. Startup seeding does not
reload tank mappings from an external CSV. Saved dip values are recalculated
only by explicit, audited corrections.

Existing pricing/payment backfills in the migration runner remain in place.
For an older database, inspect those separately with `npm run audit:prices`
and compare backups before deployment. No automatic process can reconstruct
values overwritten by an earlier correction without backup or audit evidence.

`npm test` uses a fresh disposable PostgreSQL schema. It checks master-driven
options, catalog drift, multiple-nozzle transactions, concurrent requests,
archive/restore, dependent filters and preservation of historical values.
Set `TANK_SCHEMA_LAYOUT=normalized` to run the same complete workflow suite
against separate tank/nozzle tables matching the configured database.
