# Pump System Cloud

React and TypeScript monorepo for pump operations management.

## Technical documentation

See the [Detailed Technical Architecture](architecture/TECHNICAL_ARCHITECTURE.md) for the current system design, workflows, security, complete API catalogue, database dictionary, deployment and operations guidance.

## Structure

- `client/`: React frontend
- `server/`: Express TypeScript API
- `shared/`: Shared domain types
- `architecture/`: Architecture and API documentation

## Historical rates and discounts

Fuel rates need entry only when they change; the last rate carries forward. New
nozzle entries save their applicable price, and contractor issues save their
original gross/net rates and per-litre discount. Reports use these saved values,
so later rate/discount changes do not reprice earlier entries. Historical price
corrections require an explicit transaction correction and reason.

See the [Price History Audit](architecture/PRICE_HISTORY_AUDIT.md) for the findings,
regression scenarios, legacy-data migration and operational boundaries.

## Operations reports

Managers and admins can open **Reports** to select a date range and review tank-wise
opening/closing stock, receipts, nozzle sales, recorded testing, dip comparison,
fuel and product sales, and contractor credit/debit totals. The CSV export includes
the tank and contractor breakdowns.

Book closing is calculated as opening stock + receipts - nozzle sales - testing.
The opening balance is derived from the master opening stock and all earlier
recorded movements. Dip comparison uses the latest dip measurement on or before
the report end date. Fuel sales revenue uses each nozzle entry's saved unit rate; contractor credit totals come from the contractor ledger.

Record quality/calibration fuel usage with **Fuel-In → Purpose: Testing** in IOCL Inventory.
Purchases and testing share one form and history view; testing requires a mapped nozzle.
Dip readings are entered in millimeters and converted to liters using the tank's
cylindrical dimensions.

## Tank and nozzle master

Admins can add tanks and nozzles from **IOCL Inventory**. Additional nozzles on
an existing tank must use the same capacity, dimensions, fuel, and baseline
opening stock. Fuel and machine choices are synchronized from active tank rows.
Removing a tank archives it rather than deleting it, so historical entries and
reports remain intact; archived tanks can be restored by an admin.

## Shift dates

The operating date is calculated in `Asia/Kolkata` and runs from 06:00 to 06:00.
The Day shift runs 06:00–18:00 and the Night shift 18:00–06:00. A transaction at
or after 18:00 changes to Night but keeps the same operating date; a transaction
before 06:00 belongs to the previous operating date. The server assigns this
date and shift when saving each transaction.

Report date filters use this operating date. Opening stock is the master opening
balance plus all movements before the selected start date; closing stock includes
receipts, nozzle sales, and testing through the selected end date, across both
shifts.

## Development

```powershell
npm install
npm run dev
```

## Build

```powershell
npm run build
```

## Entry forms and corrections

Payment collection, fuel rates, product sales, contractors, and expenses show entry
forms above their recent records, with separate tabs for complete history.
Inventory operation tabs provide **Entry & Recent** and **All Records** views.
Use **Correct** on a saved row to update it; inventory reading corrections recalculate
later nozzle sales and reject changes that would create negative sales.

Payment collection highlights fuels mapped to the selected machine in Tank Master
and stores the salesperson and individual fuel collection amounts. Contractor
fuel credits use the effective Fuel Rate minus the contractor's saved discount.
Received contractor payments update the ledger and its running balance.

Add products with SKU code, item name, quantity in stock, and rate. Sale amounts
are calculated by the server; stock is checked and reduced atomically. Correcting
a sale restores the old quantity before applying the new quantity and retains its
original unit rate. Existing catalogue items need stock and rate set before selling.

Schema changes are applied automatically on server startup. To apply them manually:

```powershell
npm run db:migrate
```

Workflow regression checks use a temporary isolated PostgreSQL schema and remove
it afterwards, without changing existing pump records:

```powershell
npm run test --workspace server
```

## Faster entry and searchable histories

Contractors now has separate **Credit Entry**, **New Contractor**, **Vehicle**, and
**Payment** entry choices. Only the selected form and its recent records appear.
Credit entries show a live gross/discount/final/paid/balance preview and can include
an optional payment received now; credit and payment are saved in one transaction.

Forms support Enter to submit, show validation beside each input, focus the first
invalid field, and preserve entered values after an API failure. Action bars stay
within reach while scrolling. Tabs support arrow keys, Home, and End, and dialogs
support Escape, focus trapping, and focus restoration.

Saved-record tables include search, inclusive date ranges, field filters,
pagination, and CSV export of **all matching records**, across pagination.
On small screens rows become labeled cards. Recent views still contain the latest
ten records; choose the corresponding All tab to search the complete history.

## Correction history

Each correction or inventory removal requires a reason. The server records its
user, time, original values, and resulting values in the same transaction.
Dependent stock, payment-ledger, and nozzle-chain corrections are recorded too.
Read a row's **History**, use **IOCL → Correction History** (including removed
entries), or **Reports → Correction History**. History access respects page
permissions. Corrections from before this feature cannot be reconstructed.

## Shift reconciliation

Open **Reports → Shift Reconciliation**, choose one operational date and Day or
Night, and review fuel collections, all payment-mode receipts, contractor debt
payments, expenses, and counted cash.

Expected machine fuel collections = meter fuel sales at effective rates − fuel
credit discounts − net fuel credit. Product sales are treated as paid at their
recorded payment mode. Lube credit recorded directly in the ledger is separate
from paid product sales and is not deducted again. Contractor debt payments are
additional receipts. Expected cash = opening float + cash receipts − cash expenses
− cash issued on contractor credit.

Missing effective fuel rates prevent closing. A collection/cash difference or
older records without a shift label requires an explanation. Older unlabeled
records are included in Day. Managers and admins with Reports access can save a
reviewed closure snapshot. Closing does not lock operational entry: later changes
mark the snapshot **Needs review**, and saving a revised review increments its
revision. Stale reviews are rejected. Closure revisions are also audited.

## Today’s Work and entry recovery

Signing in opens **Today’s Work**. Its tasks respect each user's page permissions
and link directly to missing nozzle readings, unset active-fuel rates, pending
local payment batches, and shift reviews. Shift reviews cover the latest seven
operational dates. The sticky header always shows operational date, Day/Night,
and shift hours in IST.

Unfinished operational forms and payment/nozzle batches are saved automatically
on the current device, separately for each signed-in user and shift. Master-entry
drafts are independent of shift. Reloading or returning to a form restores its
values. Today’s Work lists grouped drafts with Resume, View saved values, and
Discard. Drafts from another shift remain available to inspect; they are never
silently applied to the current shift. A browser-storage failure is shown in the
page. Drafts are local to the browser and do not synchronize between devices.

## Batch nozzle readings

Open **IOCL → Batch Readings** or the dashboard's **Enter batch readings** action.
The table uses active Tank Master mappings and effective fuel rates, showing each
previous/current meter value, sold quantity, amount, and batch totals. Recorded
nozzles can be included by clearing the awaiting-reading filter. Missing rates
leave amounts unpriced; readings can still be saved, while shift closing still
requires rates.

Batches save atomically. The server rechecks previous meter values, prevents
negative downstream sales, recalculates later readings when backdated entries are
added, and records the operator for affected corrections. Repeating the same batch
request returns its existing result; changing its contents under the same request
identifier is rejected. Date and shift are fixed once values have been entered.

## Contractor accounts and vehicle autofill

Select a contractor and then a registered vehicle in Credit Entry to fill the
vehicle number, driver name, and phone. Changing contractor clears those details;
manual vehicle entry remains available.

Use **View Account** or a contractor's name in the registered-contractors table to
open their outstanding balance, discounts, vehicles, and transactions. Receive
Payment and Issue Credit open forms with that contractor selected. Choose a
statement date range and use **Print Statement** to print or save PDF through the
browser. The statement includes opening, issued credit, payments, closing balance,
and every transaction in that range, without table pagination or navigation UI.
#   F u e l - P u m p - A u t o m a t i o n - S y s t e m 
 
 