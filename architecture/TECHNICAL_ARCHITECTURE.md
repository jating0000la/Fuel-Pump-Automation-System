# Pump System Cloud — Detailed Technical Architecture

**Document version:** 1.1  
**Implementation baseline:** 29 November 2026, Asia/Kolkata  
**Application/package version:** 1.0.0  
**Purpose:** Current implementation reference, developer handover, and operations guide.

This document describes the source in this workspace, including Today’s Work, Tank Master, collections, effective fuel rates, product stock, contractor accounts, inventory batches, drafts, corrections, reporting, and shift reconciliation. Production deployment recommendations are identified separately; this document does not claim that cloud infrastructure, direct IOCL integration, or automated backups have been provisioned.

See the [Price History Audit](PRICE_HISTORY_AUDIT.md) for the focused findings, regression cases and local-data check.

Source code is authoritative when behavior changes. The route catalogue and database dictionary in the appendices are extracted from current route declarations and migration DDL. This document is the consolidated current reference; older architecture notes are supplementary historical references.

## Contents

1. [System purpose and boundaries](#1-system-purpose-and-boundaries)
2. [Architecture and deployment units](#2-architecture-and-deployment-units)
3. [Repository and technology stack](#3-repository-and-technology-stack)
4. [Application lifecycle](#4-application-lifecycle)
5. [Authentication and authorization](#5-authentication-and-authorization)
6. [Frontend architecture and user experience](#6-frontend-architecture-and-user-experience)
7. [HTTP contracts and validation](#7-http-contracts-and-validation)
8. [Master data, dates, units, and numbers](#8-master-data-dates-units-and-numbers)
9. [Operational workflows](#9-operational-workflows)
10. [Reports and shift reconciliation](#10-reports-and-shift-reconciliation)
11. [Transactions, concurrency, and retries](#11-transactions-concurrency-and-retries)
12. [Correction history and removals](#12-correction-history-and-removals)
13. [Persistence model](#13-persistence-model)
14. [Configuration and local setup](#14-configuration-and-local-setup)
15. [Production deployment design](#15-production-deployment-design)
16. [Operations, backup, and recovery](#16-operations-backup-and-recovery)
17. [Testing and verification](#17-testing-and-verification)
18. [Performance considerations](#18-performance-considerations)
19. [Known limitations](#19-known-limitations)
20. [Extension and maintenance guide](#20-extension-and-maintenance-guide)
21. [Glossary](#21-glossary)
22. [Appendix A — Complete API catalogue](#appendix-a-complete-api-catalogue)
23. [Appendix B — Payload examples](#appendix-b-payload-examples)
24. [Appendix C — Complete database dictionary](#appendix-c-complete-database-dictionary)
25. [Appendix D — Dependencies and source references](#appendix-d-dependencies-and-source-references)

## 1. System purpose and boundaries

Pump System Cloud is a browser-based application for recording and reconciling fuel-pump operations. It connects physical measurements, collections, product sales, contractor credit, expenses, and shift review.

| Module | Implemented responsibility |
| --- | --- |
| Today’s Work | Permission-aware missing readings, unset rates, outstanding reviews, local drafts and batches. |
| Tank Master | Active tank/nozzle/fuel/machine mappings, dimensions, capacity, baseline opening stock. |
| Payment Collector | Salesperson-attributed collection amounts by machine, mapped fuel, and payment mode. |
| Fuel Rates | Effective-dated fuel prices, current-rate cards, history and corrections. |
| Product Sales | SKU catalogue, available quantity/rate, calculated sale amounts and transactional stock updates. |
| Contractors | Registration, discounts, vehicles, driver details, credit/payment ledger, account statements. |
| IOCL Inventory | Purchases, testing, single/batch meter readings, dip records and corrections. |
| Audit | Supported corrections with user, reason, original values and resulting values. |
| Reports | Date-range tank stock, sales, contractor credit and payment summaries. |
| Shift reconciliation | Collection/cash comparison, closure snapshots, revisions and later-change detection. |
| User Management | Active users, roles, page permissions and passwords. |

The principal boundaries are the browser, Express API, PostgreSQL, and an external tank-master CSV used at startup. CSV download and browser printing are local outputs.

There is no implemented payment-gateway settlement, direct bank/IOCL API, automatic pump hardware ingestion, accounting-package synchronization, email/SMS service, background job queue, or tenant/station isolation. Payment records describe entered receipts; they do not transfer funds. The operating roles are `salesman`, `manager`, and `admin`.

## 2. Architecture and deployment units

### 2.1 Container view

```mermaid
flowchart LR
    Operator[Operator or administrator] --> Browser[React SPA]
    Browser <--> Drafts[(Browser localStorage)]
    Browser <-->|Bearer token and JSON over HTTP| API[Express API]
    API <-->|Parameterized SQL and transactions| DB[(PostgreSQL)]
    CSV[Tank master CSV] -->|Startup import| API
    Browser --> Output[CSV download or printed statement]
```

Local development uses HTTP. HTTPS termination is a production infrastructure responsibility; Express does not configure TLS itself.

### 2.2 Backend components

```mermaid
flowchart TD
    Request[HTTP request] --> Access[Authentication and authorization]
    Access --> Route[Route and optional controller]
    Route --> Service[Domain service]
    Service --> SQL[Model or transactional SQL]
    SQL --> DB[(PostgreSQL)]
    Service --> Audit[Audit helper using the same client]
    Audit --> DB
    Route --> Response[Standard JSON envelope]
```

The code is organized in layers, but not every flow traverses every directory. Some read routes call models directly; transaction-heavy services use SQL directly; the correction utility combines validation, persistence, dependent updates and HTTP handling. There is no ORM, dependency-injection framework, event bus, or generated OpenAPI server.

| Deployment unit | Artifact | Responsibility |
| --- | --- | --- |
| Frontend | `client/dist/` | Static HTML, JavaScript and CSS. |
| API | `server/dist/server/src/index.js` | Node process exposing `/api`. |
| Shared contracts | `shared/types/index.ts` | Compile-time TypeScript domain/API interfaces through `@pump/shared`. |
| Database | External PostgreSQL service | Authoritative records, request receipts, audit and closure snapshots. |
| Master CSV | External filesystem file | Initial and repeated master synchronization. |

The API does not currently serve `client/dist`. Production hosting must provide static serving, SPA route fallback, and `/api` proxying.

## 3. Repository and technology stack

### 3.1 Workspace structure

```text
PUMP_SYSTEM_CLOUD/
├── package.json                    npm workspace scripts
├── package-lock.json               dependency lock
├── .env                            local configuration, not reproduced here
├── client/
│   ├── src/main.tsx                providers and query defaults
│   ├── src/App.tsx                 protected routing
│   ├── src/pages/                  feature screens and contractor accounts
│   ├── src/components/layout/      sidebar, sticky shift header, layout
│   ├── src/components/ui/          forms, tables, audit, batches, reconciliation
│   ├── src/hooks/                  queries, drafts, URL-selected sections
│   ├── src/services/               Axios API, CSV/history, draft serialization
│   ├── src/context/                authentication and toast providers
│   ├── src/index.css               Tailwind, mobile and print styles
│   └── vite.config.ts              aliases and development proxy
├── server/
│   ├── src/index.ts                bootstrap and router mounts
│   ├── src/config/                 environment settings and pg pool
│   ├── src/database/               additive migration and CSV/data seed
│   ├── src/routes/                 HTTP routes and access gates
│   ├── src/controllers/            conventional request/response handlers
│   ├── src/services/               calculations and transaction workflows
│   ├── src/models/                 SQL queries and row retrieval
│   ├── src/middleware/             authentication, authorization, errors
│   ├── src/utils/                  dates, envelopes, correction and audit helpers
│   └── tests/workflows.ts          isolated PostgreSQL/API regressions
├── shared/types/index.ts           shared domain contracts
└── architecture/                   technical documentation
```

Generated `dist/` files and compiled shared JavaScript are build outputs, not preferred editing targets.

### 3.2 Technologies

| Area | Technology | Use |
| --- | --- | --- |
| UI | React 18, TypeScript | Typed components and state. |
| Navigation | React Router 6 | Protected routes, accounts and query-string sections. |
| Server state | TanStack React Query 5 | Fetching, caching, mutation status and invalidation. |
| HTTP client | Axios | Same-origin `/api`, bearer headers, readable errors. |
| Styling | Tailwind CSS 3 | Shared visual system, responsive and print behavior. |
| Frontend tooling | Vite 5 | Development server and production bundling. |
| API | Express 4 | JSON routing and middleware. |
| Persistence | PostgreSQL and `pg` | Parameterized SQL, pooled connections and explicit transactions. |
| Runtime validation | Zod 3 and manual checks | Correction schemas and domain rules. |
| Authentication | bcryptjs, jsonwebtoken | Password hashing/comparison and JWT signing/verification. |
| TypeScript execution | tsx | Development watch, migrations, seed and tests. |

The repository declares Node.js `>=18.0.0`. PostgreSQL's server version is not pinned. Appendix D records dependency declarations and resolved lockfile versions.

## 4. Application lifecycle

### 4.1 API bootstrap

The bootstrap function verifies a connection with `SELECT 1`, runs migrations, runs seed/master synchronization, configures CORS and body parsing, mounts routers, installs 404/forwarded-error handlers, then listens on the configured host/port. JSON body parsing allows `10mb`. Bind errors are logged.

**Import-time prerequisite:** `seed.ts` computes its fuel-name list by reading the CSV during module evaluation. Because the entry point imports the seed module, a missing CSV can prevent startup before bootstrap's database check. An available `MASTER_CSV_PATH` is needed even when tables already contain master data.

There is no graceful shutdown/drain handler in the production entry point.

### 4.2 Migration and data backfills

`runMigrations()` creates missing tables/columns/indexes and backfills missing product SKU codes, historical sale unit rates, payment-linked contractor debit rows, one-time nozzle price snapshots and contractor gross/discount snapshots. A separate query recalculates eligible historical dip litres using stored tank dimensions and legacy dip values in millimetres converted with `dip / 10`.

The migration uses additive/idempotent statements, but includes data changes on repeated execution. There is no migration-version table, ordered migration history, down migration, or application schema-version gate. The dip recalculation runs after the primary DDL batch rather than inside an explicit transaction covering the entire migration runner.

### 4.3 Seed behavior

The seed process creates built-in `salesman`, `manager`, and `admin` usernames if absent; their development passwords are defined in source and hashed with bcrypt cost 10. Existing usernames are not overwritten. Managed-user creation uses cost 12.

Six products are seeded only when the catalogue is empty. They receive SKU codes, but initial stock and rate are zero and require setup before selling.

CSV rows are upserted by unique nozzle. Repeated startup can rewrite tank name, fuel, machine, capacity, dimensions and opening stock for matching nozzles. An upsert does not explicitly reactivate an archived row. `fuel_master` and `machines` projections are synchronized afterward.

Non-admin seed accounts inherit the database's empty permission-array default. Users created through User Management have service-level defaults when permissions are omitted. An administrator must therefore review seeded non-admin access.

### 4.4 Browser lifecycle

```mermaid
sequenceDiagram
    participant Browser
    participant Auth as AuthProvider
    participant API
    participant DB as PostgreSQL
    Browser->>Auth: Read local token
    alt Token exists
        Auth->>API: GET /api/auth/me
        API->>DB: Reload active user and permissions
        API-->>Auth: Current user
    else No token
        Auth-->>Browser: Login screen
    end
    Browser->>API: POST /api/auth/login
    API-->>Browser: JWT and user
    Browser->>Browser: Store token and open Today's Work
```

Providers are React StrictMode → QueryClientProvider → AuthProvider → BrowserRouter. The authenticated layout supplies ToastProvider.

## 5. Authentication and authorization

### 5.1 Protocol

Login compares the password against bcrypt and returns a JWT with an eight-hour expiry. Axios reads localStorage key `pump_auth_token` and sets `Authorization: Bearer <token>`.

Protected requests verify the JWT signature, then reload the account by ID. Missing/inactive users are rejected. Effective role and permissions come from the database, so deactivation and permission changes take effect on subsequent API requests. The browser user/navigation state is loaded at login/startup and may remain stale until reload; it does not override the server checks.

`JWT_SECRET` has a development fallback in source; production must supply a private secret. Logout removes the browser token. The logout endpoint acknowledges the request but does not revoke an issued JWT; password changes do not currently revoke existing tokens either.

### 5.2 Permission model

Page IDs are `payments`, `fuel-rates`, `contractors`, `products`, `expenses`, `iocl`, `reports`, and `users`. Admins bypass page gates. Other users require the corresponding stored permission.

| Operation | Access rule |
| --- | --- |
| Dashboard/current shift | Any authenticated active user; dashboard content is filtered. |
| Master fuel/machine/tank reads | Any authenticated active user. |
| Add/archive/restore tank | Admin role. |
| Payments/products/expenses/inventory | Corresponding page; explicit role list includes all three roles. |
| Fuel rates/contractors | Corresponding page, with admin bypass. |
| Reports/reconciliation reads | Reports page. |
| Save closure | Reports page and manager/admin role. |
| User administration | Admin role; granting `users` alone does not authorize a non-admin. |
| Record history | Permission associated with the resource path. |
| Inventory-wide history | IOCL page. |
| Global history | Reports page; non-admin resource types are further permission-filtered. |

Client route wrappers and hidden sidebar items improve navigation; API middleware enforces access. Today’s Work is authenticated but has no separate page permission.

### 5.3 User management

Usernames match `^[a-zA-Z0-9._-]{3,100}$`; names are required; new managed passwords require eight characters. Roles and permission values are validated. Permissions are deduplicated.

When omitted on creation, managers receive operational pages plus Reports; salesmen receive payments, products, expenses and IOCL; admins receive every page. The service prevents self-deactivation and checks that at least one active administrator remains. The count/check/update protecting the last admin is not serialized in a single dedicated transaction.

### 5.4 Current security boundaries

Implemented protections include hashed passwords, token verification, current-user checks, page/role gates, parameterized SQL values, and fixed correction-table whitelists.

Not implemented: refresh tokens, MFA, SSO, login throttling/lockout, centralized session revocation, application TLS, a security-header middleware suite, or an immutable external audit store. Tokens and drafts are browser-JavaScript-accessible localStorage data. These are architectural limits, not claims of deployed protections.

## 6. Frontend architecture and user experience

### 6.1 Routes

| Route | Component | Purpose |
| --- | --- | --- |
| `/login` | Login | Authentication. |
| `/` | TodaysWork | Default authenticated tasks/drafts. |
| `/payments` | PaymentCollector | Collections, local batch and history. |
| `/fuel-rates` | FuelRates | Current prices, rate entry and histories. |
| `/contractors` | Contractors | Separate forms and recent/full tables. |
| `/contractors/:id` | ContractorAccount | Balances, vehicles, discounts, statement. |
| `/products` | ProductSales | Catalogue, sales, stock/rate correction. |
| `/expenses` | Expenses | Entry and persisted history. |
| `/iocl` | IOCL | Master, fuel-in/testing, batches, readings, dips, audit. |
| `/reports` | Reports | Range reports, shift review and audit. |
| `/users` | UserManagement | Administrator-managed accounts. |

Deep links include `/iocl?tab=batch&find=TEST-1`, `/contractors?tab=entry&entry=payments&contractor=CON0001`, and `/reports?tab=reconciliation&date=2026-11-29&shift=Night`. `usePageSection` and controlled Tabs preserve supported sections in the URL.

### 6.2 State ownership and caching

| State | Owner | Persistence |
| --- | --- | --- |
| User | AuthContext | Token locally; user reloaded by `/auth/me`. |
| API records | React Query | In-memory cache. |
| Unsaved transactions | useDraftState | User/shift-scoped localStorage. |
| Unsaved master forms | useDraftState | User/master-scoped localStorage. |
| Page sections | Router/query parameters | URL/history. |
| Table filters/page size | Table component | Component memory. |
| Dialogs/toasts | Components/ToastContext | Transient. |
| Saved records/reviews | PostgreSQL | Authoritative persistence. |

Global query defaults: 30-second stale time, one retry, no window-focus refetch. Current shift polls every 15 seconds with 10-second stale time. Today’s Work polls every 60 seconds and is invalidated by relevant mutations.

Key families include `current-shift`, `today-work`, `tank-master`, `master-fuels`, `machines`, `fuel-rates`, `contractors`, `contractor-ledger`, `payments`, `products`, `sales-entries`, `expenses`, `iocl`, `reports`, `users`, and `correction-history`. Mutations invalidate affected datasets; generic corrections invalidate broadly. There are no server-pushed updates or WebSockets.

### 6.3 Forms, tables and accessibility

ValidatedForm checks enabled controls and focuses the first invalid input. Input/SelectControl associate labels, error text, and `aria-invalid`; an asterisk makes Input required unless overridden. Bounds/steps give immediate feedback, but the server remains authoritative. API failures preserve values.

Forms support Enter submission and sticky action bars. Tabs support arrow keys/Home/End and tabpanel relationships. Dialogs support Escape, focus trapping and focus restoration. Mobile navigation is invisible while closed; tables become labeled cards and fields use touch-friendly sizing. These mechanisms are implemented, but no accessibility certification or automated accessibility audit exists.

Table search, date/category filtering and pagination happen in the browser after fetching complete histories. Date precedence is `shift_date`, `date`, `created_at`, `timestamp`. Supported field filters include fuel, machine, contractor, category, payment mode and entry type. Page sizes are 10/25/50/100, initially 25.

CSV includes all matching records across pagination, omits action columns, uses UTF-8 BOM/CRLF, escapes quotes, and prefixes potentially executable string values. Recent screens supply ten records; All screens supply the full dataset. Pagination does not reduce API payload size.

### 6.4 Draft recovery

```text
pump:draft:v1:<userId>:<YYYY-MM-DD>:<Day|Night>:<formName>
pump:draft:v1:<userId>:master:<formName>
```

Records contain version/key/user/name/label/page/scope/savedAt/value. The hook loads the matching user/scope when ready, checks form shape and metadata, persists committed changes in a layout effect, and removes default-valued drafts. It rejects damaged records, another user's key, and external destination URLs.

The dashboard groups drafts by destination/scope, with Resume, readable values and Discard. Preferences are not separate work tasks. Other-shift drafts can be inspected but are not silently applied to the current shift. Local custom events and browser storage events refresh indicators. Multiple tabs have no conflict-resolution/merge protocol.

Drafts are local to browser/origin/device, not database backups, server records or an offline command queue. Clearing storage removes them. Logout removes the token but retains user-scoped drafts. Storage-write failure shows a banner. Successful form resets normally remove corresponding saved work.

### 6.5 Contractor statements

The account screen combines existing master data and `/contractors/ledger?contractorId=...`; there is no separate account-summary API. Vehicle/discount/balance details and payment/credit shortcuts are assembled client-side.

For the selected range: opening balance is credits minus payments before `from`; closing is opening plus in-range credits minus in-range payments. Statements use all selected transactions, not a table page. A hidden React portal supplies a print copy directly under the body; print CSS hides other body children and renders a conventional table. Browser printing can save PDF, but no server PDF generation, stored statement file, or email delivery is implemented.

## 7. HTTP contracts and validation

All routes use `/api` and normally return this envelope:

```typescript
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
```

Records generally use snake_case; contractor commands and batch contracts use camelCase in several fields. The Axios layer translates form shapes. TypeScript interfaces are compile-time contracts, not runtime schemas.

Responses vary: `{saved:true}`, `{saved:number}`, `{product}`, `{id}`, or a returned record. Appendix A lists every route; Appendix B supplies payloads.

| HTTP status | Current use |
| --- | --- |
| 200 | Most reads, updates and commands. |
| 201 | Selected creates: users, contractors, ledger entries, product/sales and inventory. |
| 400 | Most caught validation/service/database errors, including stale batch/review conflicts. |
| 401 | Missing/invalid/expired token or inactive/missing account. |
| 403 | Failed role/page gate. |
| 404 | Unknown endpoint or missing current fuel rate. |
| 500 | Errors forwarded to central error middleware. |

There is no uniform machine-readable domain error code/field-error array or 409 convention. Axios exposes `response.data.error` as the Error message; some raw database messages are returned.

Services perform explicit validation; correction handlers use Zod; database types/checks/uniqueness/FKs add protection. Client validation cannot authorize users or determine authoritative stock, prices, ledger values or meter ordering.

Corrections additionally require a trimmed 3–500-character `reason`; actor identity comes from authentication.

| Correction resource | Allowed business fields |
| --- | --- |
| Expense | category, description, amount, payment_mode. |
| Collection | amount, payment_mode, entered_by, fuel_amounts; existing fuel keys retained. |
| Rate | rate. |
| Contractor | name, contact, address, fuel_discounts. |
| Vehicle | vehicle_number, driver_name, driver_contact. |
| Contractor payment | amount, payment_mode, reference; linked ledger updated. |
| Ledger | Applicable amount/quantity, payment_mode, reference, description; linked receipts use their payment endpoint. |
| Product | SKU, name, quantity, rate. |
| Sale | Product ID, quantity, mode; amount/stock recalculated. |
| Fuel-in/testing | Quantity, plus invoice for purchase. |
| Nozzle | Current reading; optional original unit_rate for an explicit price correction; downstream quantity chain recalculated with saved rates retained. |
| Dip | Depth; litres recalculated. |

These are bounded correction commands, not arbitrary database-column patch access.

## 8. Master data, dates, units, and numbers

### 8.1 Tank Master authority

Each `master_tanks` row represents one nozzle and repeats tank details. Four nozzles on a tank therefore produce four rows. Nozzle is unique; tank name is not a separate unique key.

Active fuels are distinct fuel names from active tank rows. Collection machines derive from nonempty active `machine_no` values and are formatted `Machine <number>`. Store the raw identifier (for example `1`) in `machine_no`; the collection label adds the `Machine ` prefix. The `fuel_master` and `machines` tables remain synchronized projections/compatibility data. `/master/machines` reads the projection; `/payments/machines` derives directly from Tank Master.

Adding a nozzle on an existing tank requires identical fuel, capacity, dimensions and opening stock. Archived tanks must first be restored. Archiving/restoring updates every row with that tank name and synchronizes projections; operational history remains.

### 8.2 Effective fuel rates

Rate saves use the server's current operational date; a submitted date is not a scheduling instruction. Each change also records `effective_at` as a timestamp. Lookup selects the latest applicable row by operational date, effective_at and ID, excluding future-effective rows. The last entry carries forward for subsequent dates until a change is entered; daily rate entry is unnecessary. Duplicate unchanged rates are skipped under a rate-table writer lock.

Every saved nozzle reading captures `unit_rate`, source `fuel_rate_id` when available, and `pricing_captured_at`. Reports and shift reviews use the saved price, never a fresh join to mutable fuel-rate history. Contractor credits capture gross rate, discount per litre, net rate, discount total and final amount. Product sales save unit rate and amount. Master rate/discount changes therefore affect new entries without repricing old entries.

Historical nozzle forms have date/shift rather than an exact sale time: rate selection uses the selected shift's end (Day 18:00, Night next 06:00 IST), capped at the present instant. A later shift/day's rate is excluded. The shared historical rate SQL also recovers an earlier value from correction_history when a later audited rate correction would otherwise leak into that historical quote. For a price change within a meter interval, record a meter boundary at the change or explicitly correct the original rate with evidence; the software cannot infer how many litres were sold on each side of an unrecorded change.

There is no unique `(fuel_name,date)` constraint because multiple same-day changes are supported. Correcting a rate-history row is audited and affects applicable future entries; it does not change saved transaction prices. To repair a historical transaction's price, correct that nozzle entry explicitly with a reason. An unpriced saved reading stays unpriced until that explicit correction, even if a rate is announced later.

### 8.3 Time model

| IST time | Operational date | Shift |
| --- | --- | --- |
| 00:00–05:59:59 | Previous calendar date | Night |
| 06:00–17:59:59 | Current calendar date | Day |
| 18:00–23:59:59 | Current calendar date | Night |

The helper uses a fixed UTC+05:30 offset and returns timezone label `Asia/Kolkata`. PostgreSQL DATE OID 1082 is parsed as a plain string, avoiding JavaScript Date conversion for business dates.

Collection, expense, product-sale and contractor services assign the current date/shift. Fuel-in/testing/dip accept validated dates and derive current shift for the current operational date or Day for another date. Single-nozzle entry can accept a supplied shift; batch entry explicitly carries date and shift. Null legacy shift labels mean Day in reconciliation and batch chronology.

### 8.4 Units and precision

The current UI/model uses INR for money, litres for fuel quantities/capacity, centimetres for tank dimensions, and millimetres for dip input. Dip is divided by 10 before volume calculation.

PostgreSQL NUMERIC/DECIMAL OID 1700 is globally parsed with `Number`. Fixed-scale database decimals therefore become JavaScript numbers for calculations. Services explicitly round many monetary totals to cents; they do not use a decimal-arithmetic library. BIGSERIAL audit IDs may arrive as strings. Most operational timestamps are TIMESTAMP without timezone; audit, batch receipt and closure timestamps use TIMESTAMPTZ.

## 9. Operational workflows

### 9.1 Today’s Work

`GET /work/today` returns current shift and permission-filtered tasks:

- IOCL: active nozzles with no reading in the current operational date/shift.
- Fuel Rates: active fuels with no positive effective rate.
- Reports: recorded/closed shifts from the current and previous six operational dates. The current shift is included even without activity; future Night on a current Day is excluded. Candidates are reconciled and only `open`/`needs_review` results are shown.

Pending collection batches and saved drafts are read from localStorage, not this endpoint. This is not a cross-device work queue or a list of all historical unreviewed shifts.

### 9.2 Collection entry

1. Select a machine from active mappings; only its mapped fuels are enabled/highlighted.
2. Enter salesperson, mode and per-fuel collection amounts.
3. Add to the local batch, with edit/remove before submission.
4. Submit all entries to `/payments`.
5. The server validates active machine membership, allowed fuel keys, finite nonnegative amounts, salesperson and mode; it recalculates the total and assigns date/shift.
6. Insert all rows in one transaction.

Collection amounts are not automatically generated from meter readings. Separate receipt and measurement records allow reconciliation. `entered_by` is operator-entered salesperson attribution, not an immutable authenticated actor ID.

### 9.3 Fuel-rate batch

All entries are validated against active fuels and positive finite rates with at most two decimal places before insertion. Duplicate fuels in one batch are rejected. The batch is saved atomically with the server-chosen operational date and effective timestamp. Unchanged values are skipped; saved count can be zero. Correcting history is audited but never automatically reprices saved transactions or changes their closure fingerprints.

Current-rate cards appear above the input form; recent history appears below and complete history in another tab.

### 9.4 Catalogue and product sales

Catalogue creation stores unique uppercase SKU, item name, available quantity and rate. New UI-created items have empty pack size. Seeded items retain pack sizes but start with zero stock/rate.

Sale input is `product_id`, `quantity`, `mode`; browser amount is a preview only. The service locks product rows in ascending ID order, reads stock/rate, rejects overselling, computes amount, writes a sale with unit-rate snapshot, reduces stock and commits.

A sale correction locks the sale and products, restores its previous quantity when it has a product ID, validates/reapplies the replacement, and saves stock/sale audits together. Keeping the same product retains its original unit rate; a legacy sale without product_id also retains its rate when the selected name and pack size match. Changing to a different product uses its current rate. There is no separate product purchase-order, receipt or stock-movement ledger.

```mermaid
sequenceDiagram
    participant UI as Product form
    participant API as Product service
    participant DB as PostgreSQL
    UI->>API: Product ID, quantity, mode
    API->>DB: BEGIN and lock product rows
    API->>DB: Read stock and rate
    alt Sufficient stock
        API->>DB: Insert sale and reduce stock
        API->>DB: COMMIT
        API-->>UI: Saved
    else Invalid entry
        API->>DB: ROLLBACK
        API-->>UI: Validation error
    end
```

### 9.5 Contractors and vehicle autofill

Contractor IDs are generated as `CON` plus padded `COUNT(*) + 1`. Fuel discounts are JSON keyed by active fuel name, in rupees per litre.

Vehicle registration loads the contractor's canonical name, strips spaces/hyphens, uppercases registration, and checks the pattern below. There is no database uniqueness constraint on contractor/vehicle number.

```text
^(?:[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$
```

Credit entry lists only the selected contractor's registered vehicles. Selection fills vehicle number, driver name and phone. Changing contractor clears those fields. Manual entry remains available and missing driver details require completion.

### 9.6 Credit and payment ledger

A ledger `credit` increases contractor debt; `debit` decreases it and is shown as **Payment received**. Categories are cash, fuel and lube. Credits require vehicle, driver and phone; telephone validation accepts the service's 7–20-character phone pattern.

For fuel credit, the server validates active fuel/positive quantity, loads effective rate and contractor discount, and computes:

```text
net_rate = max(0, effective_rate - discount_per_litre)
final_amount = round(quantity * net_rate, 2)
discount_amount = round(quantity * (effective_rate - net_rate), 2)
```

Zero final amount is rejected. Gross rate, discount_per_litre, net rate, quantity, final amount and total discount are stored. Quantity correction reuses the saved per-litre discount/net rate, so changing the contractor master from ₹1/L to ₹0.50/L does not change prior issues. Master reads are protected with FOR SHARE inside the credit transaction.

An optional `paidAmount` must be 0–final amount on a credit. Credit, contractor payment and linked debit ledger row commit together. Ordinary payment entry also writes payment and debit together. Unique `payment_id` prevents multiple ledger links to one payment.

Direct debit ledger commands may exist without `contractor_payments` rows; reconciliation includes ledger debits as receipts. The legacy driver-credit endpoint writes a separate table and does not automatically feed current ledger/report balances. It now calculates its own fuel/discount/final snapshots on the server and ignores client-supplied calculated totals.

Running balance is a window sum by contractor, ordered by operational date, creation time and ID. Summaries calculate credit minus debit.

### 9.7 Purchase and testing

Fuel-In exposes Purpose Purchase or Testing. Purchase validates active tank, quantity and capacity, verifies any nozzle belongs to the tank, derives fuel from Tank Master, and writes `fuel_in`. Testing requires a mapped nozzle and writes `fuel_testing`, deriving its tank/fuel; it is not inserted as a purchase.

The UI combines both histories while preserving record kind and correction path. The compatibility testing API remains although there is no separate testing-entry page. Purchase validation compares one receipt quantity with tank capacity; it does not enforce projected stock after receipt.

### 9.8 Nozzle batches and meter chronology

Context returns active mappings, previous readings, effective rates, and whether a nozzle already has a reading in the selected shift. Preview quantity is current minus previous; preview amount is quantity times rate. Missing rates produce unpriced previews but do not block recording. Saving captures the applicable price once. Later meter-chain changes retain each row's saved price; a price correction requires an explicit positive unit_rate and reason.

A batch has a UUID `requestId` and 1–500 unique nozzle entries with current and expected-previous readings. Current readings must be finite, nonnegative, and support two decimal places.

```mermaid
sequenceDiagram
    participant UI as Batch form
    participant API as Batch service
    participant DB as PostgreSQL
    UI->>API: Read date and shift context
    API-->>UI: Mappings, previous meters and rates
    UI->>API: UUID, readings and expected previous values
    API->>DB: BEGIN and lock nozzle_readings
    API->>DB: Check request receipt and hash
    alt Exact retry by same operator
        API->>DB: COMMIT
        API-->>UI: Original saved count, replayed=true
    else New command
        API->>DB: Validate active mappings and expected meters
        API->>DB: Insert readings and rebuild affected chains
        API->>DB: Audit changed later readings and COMMIT
        API-->>UI: saved count, replayed=false
    end
```

Order is operational date, Day before Night, timestamp, ID. A chain begins at meter zero without earlier data. A backdated insert adjusts later deltas and rejects any negative sale. The first submitted cumulative reading therefore becomes sold quantity unless opening readings have been deliberately populated.

The receipt table stores UUID, SHA-256 payload hash, date/shift, authenticated operator ID and count. Hash input sorts entries by nozzle. It retains each entry object's JSON field order and any extra properties rather than fully canonicalizing objects; retries should preserve the same field structure. Repeating an exact command by the same operator returns its result. Changed payload/operator under that UUID is rejected.

Single-reading entry delegates to this engine with a generated UUID. Browser batch date/shift become fixed once readings exist; draft recovery preserves UUID. Refreshing previous readings changes the comparison baseline, so operators must review recalculated quantities before submission.

### 9.9 Dip formula

For radius `r`, length `L`, and liquid depth `d` in centimetres (horizontal cylindrical tank):

```text
s = r - d
volume_cm3 = L * (r*r*acos(s/r) - s*sqrt(2*r*d - d*d))
litres = round(volume_cm3 / 1000, 2)
```

The client shows a live estimate from the entered centimetre depth. It sends the equivalent millimetre value to the API, preserving the existing dip-record storage unit; the service uses the same shared formula for persistence and corrections. Depth must be between zero and the tank diameter. Positive radius/length are required.

## 10. Reports and shift reconciliation

### 10.1 Date-range report

`/reports/operations?from=...&to=...` includes both shifts for each operational date. It combines separate SQL reads rather than one shared repeatable-read snapshot.

```text
opening = master_opening + earlier_receipts - earlier_nozzle_sales - earlier_testing
closing = opening + period_receipts - period_nozzle_sales - period_testing
dip_gap = closing - latest_dip_litres_on_or_before_to
```

Tank/nozzle rows are grouped by tank/fuel; repeated capacity/opening values use MAX and activity uses BOOL_OR, avoiding multiplication of baseline stock. The dip is the latest on/before the report end date.

Fuel revenue sums each nozzle reading's quantity multiplied by its saved unit_rate; unpriced litres are reported. Product revenue sums stored sale amounts. Contractor figures use the current ledger, not legacy driver credit. The range report's mode breakdown reads machine `payments` only, while reconciliation combines additional receipt sources.

**Testing convention:** stock subtracts testing separately from entered nozzle sales. If testing is already included in those meter deltas, operational entry must prevent double counting; the software does not allocate tests against meter sale quantities automatically.

### 10.2 Reconciliation formulas

The shift service loads nozzle readings (including saved prices), collections, product sales, contractor ledger and expenses. Mutable fuel-rate history is not a financial source for already saved entries.

```text
fuel_sales = sum(nozzle_sale_qty * saved_unit_rate)
fuel_discounts = sum(fuel-credit discount_amount)
net_fuel_credit = sum(fuel-credit amount)
expected_fuel_collections = fuel_sales - fuel_discounts - net_fuel_credit
actual_fuel_collections = sum(machine payment amounts)
collection_difference = actual_fuel_collections - expected_fuel_collections
```

Combined receipt modes include machine collections, paid product sales and contractor ledger debits. Ledger-only lube credit is separately reported, not deducted again from paid product sales.

```text
expected_cash_without_float = cash_receipts - cash_expenses - cash_credit_issued
expected_cash = entered_opening_float + expected_cash_without_float
cash_difference = counted_cash - expected_cash
```

The opening float is manually entered for the review; it is not automatically carried forward.

### 10.3 Consistent snapshot and fingerprint

Reconciliation reads use `REPEATABLE READ READ ONLY`; closure uses a repeatable-read transaction. Source rows are read in stable ID order. Price snapshots participate through the nozzle rows; a new rate-master entry alone does not change a saved shift fingerprint. SHA-256 hashes JSON serialization of the source datasets.

Full rows participate, so a nonfinancial edit may still trigger re-review. Tank metadata, receipts, testing and dips are not directly included in this fingerprint. This is primarily a sales/receipts/credit/expense/cash review, not a complete immutable stock close.

### 10.4 Closure lifecycle

A manager/admin with Reports access can save a review with valid date/shift, finite nonnegative cash at two-decimal precision, notes up to 1,000 characters, and the current fingerprint. Sold litres without rates block closure. A collection/cash variance over ₹0.01 or unlabeled legacy-shift records requires at least three trimmed explanation characters.

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Closed: Save reviewed snapshot
    Closed --> NeedsReview: Fingerprinted sources change
    NeedsReview --> Closed: Save updated review and revision
```

Status is derived, not a database status column. A unique date/shift closure stores snapshot, fingerprint, cash, notes, operator, time and revision. Updates increment revision and are audited.

Closure does not lock operational entry or form a barrier against writes committed after its read snapshot starts. Later changes are detected on a subsequent read. Concurrent closure serialization failures are not automatically retried.

## 11. Transactions, concurrency, and retries

| Workflow | Atomicity and locks |
| --- | --- |
| Collections/rate batches | Whole batch transaction; rate writes take SHARE ROW EXCLUSIVE on fuel_rates and skip unchanged values. |
| Product sale | Product `FOR UPDATE` in ascending ID order; sale and stock together. |
| Sale correction | Sale/product locks, restore/reapply quantity, audits together. |
| Product correction | Product row lock, update and audit. |
| Contractor payment | Payment plus linked debit ledger. |
| Credit with immediate payment | Contractor FOR SHARE protects the discount quote; credit, price/discount snapshots, payment and linked debit commit together. |
| Legacy driver credit | Contractor FOR SHARE, server-calculated price snapshot and insert in one transaction. |
| Nozzle batch/single | SHARE ROW EXCLUSIVE readings-table lock; receipt, inserts, recalculation, dependent audit. |
| Nozzle correction/removal | Same table lock, chain recalculation and audit. |
| Other corrections | Target FOR UPDATE, dependent changes and audit. |
| Master create/archive/restore | Master changes and projection synchronization. |
| Shift read/close | Repeatable-read snapshot; closure plus audit on closing. |

Other transactions inherit the database's configured default isolation, normally Read Committed unless deployment changes it. Nozzle locking serializes participating writers across every nozzle. Context reads may become stale, so expected values are checked under the write transaction.

Only nozzle batches have persisted request idempotency. Retrying another successful create/payment after a lost response can duplicate records. There is no general command receipt, automatic transaction retry, or distributed command queue.

## 12. Correction history and removals

The audit helper records type/ID, complete original and corrected JSON, authenticated actor ID/name, reason and time using the same client/transaction as the mutation. Identical snapshots are skipped.

It is append-only through the API, not immutable at database privilege level. There are no protecting triggers, separate audit credentials, external archive, or tamper-evident chain.

Dependent audit behavior includes contractor-name propagation, linked payment-ledger changes, product-stock changes during sale correction, and downstream meter corrections. Fuel-credit quantity changes preserve stored net rate and discount_per_litre (legacy fallback derives it from stored total/quantity). Dip corrections recompute litres. Closure revisions retain old/new snapshots.

Inventory removal physically deletes the operational row while retaining its original snapshot with corrected JSON null. There is no restore/undo endpoint. Tank archive is different: rows remain with `active=false`.

Correction history does not universally cover record creation, seeds/migrations, user administration, or master archive/restore. It is not an audit of every possible database write.

Record history maps a resource path through a fixed whitelist to its table and permission. Caller-supplied table names are never directly interpolated. IOCL history includes removed inventory; global history requires Reports and further filters non-admin resource types by permission.

## 13. Persistence model

| Family | Tables |
| --- | --- |
| Access | app_users |
| Masters/projections | master_tanks, fuel_master, machines, products, contractor_master, contractor_vehicles |
| Rates | fuel_rates |
| Operations | payments, sales_entries, expenses, fuel_in, fuel_testing, nozzle_readings, dip_records |
| Contractor finance | contractor_payments, contractor_ledger, legacy contractor_driver_credit |
| Reliability/review | nozzle_reading_batches, correction_history, shift_closures |

### 13.1 Physical relationships

```mermaid
erDiagram
    contractor_master o|--o{ contractor_vehicles : contractor_id
    products o|--o{ sales_entries : product_id
    contractor_payments o|--o| contractor_ledger : payment_id
    nozzle_reading_batches o|--o{ nozzle_readings : batch_id
    fuel_rates o|--o{ nozzle_readings : fuel_rate_id
```

These are the migration-declared FKs. Other associations are logical string/integer references, including tank/fuel/nozzle names, many contractor IDs, audit actors, batch operators and closure users. Do not assume every conceptual relationship has an enforced FK.

### 13.2 Modeling choices

- Tank details repeat per nozzle and need application-level consistency checks.
- Transaction names, driver details and selected prices are denormalized snapshots.
- Product availability is mutable stored quantity; tank stock and contractor balance are movement-derived.
- Fuel readings, product sales and contractor credits retain price snapshots; reports use saved transaction values.
- JSONB supports complete audit and closure snapshots.
- Unique ledger payment linkage supports repeat-safe payment backfill.
- Legacy nullable fields remain; application validation is often stricter than DDL.

There is no tenant key, universal soft deletion, row-version convention or automatic updated_at field. Appendix C documents every final column, table-level constraint and explicit index from migration source.

## 14. Configuration and local setup

### 14.1 Environment contract

The API loads `../.env` relative to its working directory. Root npm workspace commands run the server with `server/` as the working directory, resolving the repository-root `.env`. Launching the compiled entry from another directory changes that resolution; configure the service working directory explicitly or supply process environment variables.

| Variable | Source default | Purpose |
| --- | --- | --- |
| PGHOST | 127.0.0.1 | PostgreSQL host. |
| PGPORT | 5433 | PostgreSQL port. |
| PGUSER | postgres | Database login. |
| PGPASSWORD | Empty | Database password. |
| PGDATABASE | pump_system | Database name. |
| PORT | 3000 | HTTP listener port. |
| HOST | 127.0.0.1 | HTTP bind address. |
| NODE_ENV | development | Environment label; does not itself enforce production security. |
| CLIENT_URL | http://localhost:5173 | Allowed CORS origin. |
| JWT_SECRET | Development fallback in source | JWT signing/verification secret. Replace for deployment. |
| MASTER_CSV_PATH | Developer workstation path in source | Required tank-master CSV path. |

Pool settings are fixed in code: maximum 20 clients, 30-second idle timeout and 5-second connection timeout. The explicit pool configuration does not configure PostgreSQL TLS. Do not assume a managed-database SSL requirement is handled without changing/configuring the connection implementation.

The Vite development server uses port 5173 and proxies `/api` to `http://127.0.0.1:3001`. The API default is 3000. Set `PORT=3001` for the supplied proxy or deliberately update both sides. If Vite selects another available port, align CLIENT_URL with the actual browser origin.

An illustrative root `.env`, with placeholders rather than deployment credentials:

```dotenv
PGHOST=127.0.0.1
PGPORT=5433
PGUSER=pump_app
PGPASSWORD=replace-with-a-database-password
PGDATABASE=pump_system
HOST=127.0.0.1
PORT=3001
CLIENT_URL=http://localhost:5173
JWT_SECRET=replace-with-a-long-random-secret
MASTER_CSV_PATH=C:/pump-data/tank-master.csv
NODE_ENV=development
```

### 14.2 Prerequisites and startup

1. Install a Node.js version satisfying the root package engine (`>=18`) and its npm. For a new deployment, select a supported runtime and validate the dependency/build baseline rather than treating the engine minimum as a support policy.
2. Provide PostgreSQL, a database, and credentials with the privileges required by startup DDL and seeding. The repository does not provision the database service or roles.
3. Place the master CSV at MASTER_CSV_PATH, with the exact supported headers and valid dimensions/mappings.
4. Create the root environment file using real local configuration.
5. Install the lockfile dependencies, then start the workspace processes.

From the repository root:

```powershell
npm ci
npm run dev
```

Alternatively, use separate terminals with `npm run dev:server` and `npm run dev:client`. Server startup performs migrations and seeding automatically; separate `npm run db:migrate` and `npm run db:seed` commands are available for explicit maintenance. Inspect their effects before running against populated data.

```powershell
npm run build
npm start
```

The build compiles the API and generates `client/dist`. `npm start` starts only the API; it does not host the built client. `npm run preview --workspace client` is available for inspecting a built client, but it is not a configured production hosting service.

### 14.3 Master CSV contract

```csv
Tank,Capacity,Diameter,Length,Radius,Nozzle,Fuel,Machine no,OpeningStock
Tank 1,20000,250,450,125,N1,MS,1,10000
```

This line illustrates the header and units, not a certified calibration. Dimensions are centimetres; opening/capacity are litres. Capacity/dimensions must describe the real installation. CSV parsing uses comma splitting rather than a full quoted-field parser, so fields containing commas or embedded newlines are unsupported. Radius can be derived from diameter when missing. Startup upserts by nozzle and can overwrite application-edited master metadata; preserve the authoritative file as part of operations.

## 15. Production deployment design

This section is a recommended deployment arrangement, not infrastructure already delivered by this repository.

```mermaid
flowchart LR
    User[Browser] -->|HTTPS| Edge[Reverse proxy and static host]
    Edge --> SPA[client/dist with SPA fallback]
    Edge -->|/api| App[Node API service]
    App --> DB[(Restricted PostgreSQL)]
    Secrets[Managed environment and secrets] --> App
    Master[Controlled master CSV mount] --> App
    DB --> Backup[Encrypted external backups]
```

### 15.1 Runtime and release requirements

- Build from a reviewed lockfile with `npm ci` and `npm run build`; deliver the API output and required runtime dependencies, client assets, and controlled configuration.
- Serve the client with an SPA fallback for paths such as `/contractors/CON001`; route `/api` to the API without rewriting it to HTML.
- Terminate HTTPS at the proxy, configure the browser origin, restrict direct API/database access and supply appropriate headers. CORS is not authentication.
- Set a strong JWT secret and database credentials through managed environment/secrets. Replace development user passwords before opening access.
- Mount a reviewed master CSV; allow the API to read it and verify its startup reconciliation will not undo intended master changes.
- Supervise the process and retain structured startup/error logs. No process manager or container service definition is supplied.
- Decide who runs migrations, how DDL privileges are controlled, and how releases are serialized. Current startup runs migrations/seeds in each API instance, so simultaneous rollout/startup requires coordination.
- Configure database TLS if required by the selected host; the present explicit PoolConfig has no SSL setting.

A single API instance is the simplest baseline. Multiple instances share PostgreSQL-backed batch receipts and closures, but do not provide a deployment migration lock, general create idempotency, distributed rate limiting or cross-instance job scheduling. Nozzle table locks remain shared contention points.

### 15.2 Security hardening priorities

| Area | Existing behavior | Recommended deployment/engineering control |
| --- | --- | --- |
| Transport | HTTP API; local dev proxy | HTTPS and restricted network paths. |
| Identity | bcrypt, expiring JWT, active-user checks | Replace seed credentials; add login throttling and monitoring. |
| Browser token | localStorage | Apply strong XSS controls; evaluate a secure cookie/token lifecycle design if requirements justify it. |
| Logout/password reset | No token revocation | Add revocation/session versioning if immediate invalidation is required. |
| Database | Parameterized values, pooled transactions | Least privilege, encrypted backups, TLS where required. |
| Audit | Transactional correction snapshots | Restrict DB alteration; export/retain audit independently if needed. |
| Operations | Console logs and process health | Central logs, alerting, readiness and restore drills. |
| Browser cache | Query cache persists until reload/eviction | Clear identity-scoped query data on account changes. |

No MFA, password recovery email, account lockout, CSP/security-header middleware, request-rate limiter or centralized secret manager is implemented. Treat these as follow-up work, not claims about current controls. Log operational failures without copying passwords, tokens or unnecessary personal data into logs.

## 16. Operations, backup, and recovery

### 16.1 Operational signals

`GET /api/health` reports that the HTTP handler is alive, with a timestamp. It does not execute a database query and is not a database-readiness probe. Startup does check PostgreSQL connectivity before listening, but later database failure can coexist with a healthy HTTP response.

Recommended monitoring includes API availability/error/latency, pool saturation, database storage and locks, failed logins, failed nozzle batches, missing fuel rates, reviews needing attention, and backup age. Today's Work is a user-facing operational checklist, not a background monitoring/alert service.

### 16.2 Backup scope and recovery procedure

Back up PostgreSQL, the master CSV, protected configuration/secrets, and the release/lockfile needed to rebuild. Browser drafts are device-local and are not included in a server backup. No backup schedule, retention policy, recovery point objective or recovery time objective is configured in code; choose and measure these with the operator.

Recommended recovery sequence:

1. Restore a database backup into a separate recovery environment first, including indexes, constraints, audit, batch receipts and closure snapshots.
2. Restore the matching master CSV and application release; inspect the effects of startup migrations/seeding before connecting it to the restored database.
3. Verify user access, active mappings, product stock, balances, stock reports and representative shift fingerprints.
4. Investigate unexpected startup backfills or master changes before returning service.
5. Switch traffic after checks pass and document the recovery point and any re-entry required.

Use PostgreSQL backup/restore tooling appropriate to the deployment and test restoration periodically. Snapshotting application source alone does not preserve operational data.

### 16.3 Incident guide

| Symptom | First checks |
| --- | --- |
| API fails before listening | MASTER_CSV_PATH/readability first, then DB credentials, migration/seed errors, bind host/port. |
| Client gets connection errors | Actual Vite port, `/api` proxy target, API port and browser origin. |
| Login rejected | Active user, credentials, seeded permissions versus managed-user permissions. |
| Record returns 400 | Read the JSON `error`; inspect required fields, active mappings, numeric/date rules, stale previous meters and correction reason. |
| Blank/failed inventory view | Browser console/network response, data shape and authenticated master/inventory queries. |
| Shift cannot close | Unpriced litres, stale fingerprint, cash validation or required variance/legacy-shift explanation. |
| Shift changes to Needs review | Inspect transaction corrections/new entries and migration rollout; compare audit history. Rate-master changes alone do not reprice saved entries. |
| Incorrect physical/book stock | Opening baseline, chronology, purchase/testing entries, testing double count and dip dimensions/units. |
| Product availability differs | Sales/corrections and manual catalogue quantity changes; there is no independent stock-movement ledger. |
| Draft missing | Browser origin/device, signed-in user, date/shift/scope, storage availability and draft metadata. |

## 17. Testing and verification

### 17.1 Repository checks

| Command | Verifies |
| --- | --- |
| npm run build | TypeScript API/client compilation and Vite production bundle. |
| npm test | Database-backed workflow integration script. |
| npm run db:migrate | Explicit schema/backfill execution; mutates the configured DB. |
| npm run db:seed | Explicit seed/master synchronization; mutates the configured DB. |
| npm run audit:prices | Aggregate repeatable-read, read-only audit of configured DB price history; no startup/migration/seed writes. |

`server/tests/workflows.ts` uses a unique temporary PostgreSQL schema and a pool search path, creates its fixtures and starts an ephemeral HTTP application for route checks. It requires database connectivity and permission to create/drop schemas. It is a custom integration runner, not a Jest/Vitest unit-test suite or a measurement of production capacity.

Coverage includes operational dates, master consistency, rates, stock/report calculations, product stock and corrections, contractor discount/payment flows, permission gates, inventory correction/removal, nozzle batch retries/conflicts/chronology, audit and shift review behavior. Review the test source for precise assertions; this is not a claim of exhaustive branch coverage or automated browser accessibility coverage.

The workflow runner also invokes priceHistory.ts to verify carry-forward, ₹1/L → ₹0.50/L discount changes, same-day rates, saved-price corrections, future-rate exclusion, report/closure stability, legacy backfill, unpriced-entry audit and legacy product-price preservation.

For a release, run the build and integration suite against an appropriate test database, then verify key browser workflows with realistic fixtures. Pay particular attention to account switching, mobile tables, local drafts, stale batch context, correction dialogs, CSV export and printed statements.

### 17.2 Documentation verification

This document is a source review, not a fresh production audit or deployment certification. API declarations, DDL, dependency lockfile and source links are checked when generating the appendices. Example JSON and Markdown links/anchors are validated separately. No production records need modification to validate documentation.

## 18. Performance considerations

The current design favors a small installation and clear operational workflows over arbitrarily large datasets.

| Characteristic | Consequence and scaling direction |
| --- | --- |
| Full history endpoints | Client filtering/pagination does not limit database/network volume; introduce server-side indexed filters, pagination and bounded exports as data grows. |
| Nozzle table-level writer lock | All participating nozzle mutations serialize; measure wait time before replacing with carefully ordered finer-grained locks. |
| Whole affected reading chains | Backdated entry/correction cost grows with history; preserve chronology correctness when optimizing. |
| Full source fingerprint | Reconciliation serializes shift source rows; large shifts increase memory/latency. |
| Parallel operations-report reads | Can be fast but lack one shared snapshot; use a shared consistent snapshot if required. |
| Repeated startup backfills | Startup time/locking grows; replace with versioned, controlled migrations. |
| Fixed pool maximum 20 | Across instances total connections multiply; size with database capacity. |
| Polling and broad invalidation | More reads during active sessions; use scoped invalidation and tune polling based on measured usage. |
| JSONB snapshots | Audit/closure storage grows with edits/revisions; define retention/index strategy without losing traceability. |

No benchmark, throughput guarantee, maximum historical dataset, or load-test result is included. Analyze PostgreSQL query plans and measured workload before adding indexes or architectural components.

## 19. Known limitations

These are implementation characteristics or engineering follow-ups, not evidence of a current production incident.

1. **Master authority:** startup CSV upserts can replace master edits. Define ownership and a safe synchronization policy.
2. **Migration lifecycle:** no version ledger/down migrations; recurring backfills and multi-instance startup need release coordination.
3. **Single installation:** no station/tenant isolation, per-station time zone or multi-currency model.
4. **Money:** PostgreSQL numeric values become JavaScript numbers; explicit rounding exists but arbitrary-precision arithmetic is not universal.
5. **Fuel history:** timestamped changes and transaction snapshots protect saved prices. Historical forms know the shift boundary, not exact sale time; mixed-rate meter intervals require boundary readings. Legacy migration cannot reconstruct a rate previously overwritten or absent from history.
6. **Meter baseline/testing:** first readings start from zero; testing is separately deducted from book stock and requires a consistent entry convention.
7. **Stock:** product quantity can be edited without a full stock movement register; receipt validation does not enforce projected tank fill.
8. **Legacy finance:** driver-credit records remain separate; historical sales may lack product IDs; missing shift labels are treated as Day in review.
9. **Identifiers/constraints:** contractor COUNT-based IDs can collide under concurrency/deletion; many associations lack FKs and numeric DB checks.
10. **Duplicate commands:** durable idempotency covers nozzle batches, not every create or payment submission.
11. **Review semantics:** closure records a consistent snapshot and detects later changes; it does not freeze entries or include every inventory source in its hash.
12. **Audit scope:** correction audit is useful but not universal, immutable or an automatic undo mechanism.
13. **Account lifecycle:** logout/password changes do not revoke existing JWTs; browser query cache is not cleared on logout; local drafts remain by design.
14. **Error handling:** some route handlers directly use async functions under Express 4 without a rejection wrapper. Central error middleware does not automatically catch every rejected async handler; standardize this before relying on one error path.
15. **Data access:** full-list history endpoints and global nozzle locks require attention as volume/concurrency grow.
16. **Infrastructure:** TLS, backups, monitoring, deployment automation, process shutdown/draining and recovery objectives need deployment work.

## 20. Extension and maintenance guide

For a domain change, inspect both `shared/types/index.ts` and the runtime handler/service. Shared interfaces do not validate untrusted input. Keep authoritative totals, ownership checks, availability and mapping validation on the server.

Recommended change sequence:

1. Define the operational rule, date/shift assignment, actor/permission scope, units and correction semantics.
2. Add schema changes and backfill/compatibility rules; introduce versioned migrations before substantial production evolution.
3. Update shared response contracts and server validation. Keep table/resource identifiers whitelisted and values parameterized.
4. Implement the transaction with an explicit lock order. Include dependent corrections and audit in the same transaction.
5. Update report/reconciliation formulas and fingerprint coverage where the new source affects reviewed totals.
6. Add API client/query keys, appropriate invalidation, drafts, accessible form errors, recent/history views and correction actions.
7. Add meaningful workflow tests, run build/integration checks, update this document and deploy with a reviewed data migration plan.

For a new page permission, update the shared page identifiers, server authorization, default grants, route/sidebar guards, Today's Work visibility and audit resource mapping together. A visible navigation link is not a security boundary.

For a new payment mode or fuel, trace shared constants, server validators, master-derived choices, amount/mode totals, legacy data and CSV/report outputs. Fuel choices should continue to come from active Tank Master; do not restore page-specific hard-coded fuel lists.

## 21. Glossary

| Term | Meaning in this application |
| --- | --- |
| Operational date | Date of the 06:00–06:00 operating window in fixed UTC+05:30. |
| Shift | Day 06:00–18:00 or Night 18:00–06:00 within that date. |
| Tank Master | Per-nozzle mapping plus repeated tank dimensions, fuel, machine and stock baseline. |
| Collection | Entered receipt against a machine/fuel/payment mode. |
| Nozzle reading | Cumulative meter value whose chronological delta is sold quantity, with a saved applicable unit price. |
| Testing | Fuel dispensed for calibration/testing, recorded separately from purchases. |
| Dip | Physical tank depth in millimetres converted through cylindrical geometry. |
| Credit | Contractor debt/issued value, increasing balance. |
| Debit | Payment received, decreasing contractor balance. |
| Discount | Per-litre contractor reduction and its stored total amount. |
| Fingerprint | SHA-256 of the selected reconciliation source snapshot. |
| Closure/review | Saved cash/reconciliation snapshot and revision for date/shift. |
| Needs review | Saved fingerprint differs from current review source fingerprint. |
| Draft | Browser-local unsaved form state scoped to user and, where applicable, shift. |
| Correction | Supported mutation with reason, actor and before/after snapshots. |
| Void | Physical removal of an inventory row with retained audit snapshot. |
| Archive | Retaining master rows while setting active=false. |

<a id="appendix-a-complete-api-catalogue"></a>
## Appendix A — Complete API catalogue

Paths below include the `/api` prefix. Route rows are derived from current router declarations; query/body notes and success contracts are documented from handlers/services. Errors use the envelope and status behavior in section 7. All routes other than health and login require a valid active-user token.

| Method | Path | Success | Input | Success data |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | 200 | None; public | `{status:"ok", timestamp}`; no live DB probe |

### A.auth — auth

Login is public; me/logout require authentication.

Source: [authRoutes.ts](../server/src/routes/authRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/login` | 200 | username, password | {token, user}; public login |
| GET | `/api/auth/me` | 200 | Bearer token | Current AuthUser |
| POST | `/api/auth/logout` | 200 | Bearer token | message only; no token revocation |

### A.master — master

Authenticated reads; admin-only master mutations.

Source: [masterRoutes.ts](../server/src/routes/masterRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/master/fuels` | 200 | None | {fuels: string[]} |
| GET | `/api/master/machines` | 200 | None | {machines: string[]} |
| GET | `/api/master/tanks` | 200 | ?includeInactive=true optional | {tanks} |
| POST | `/api/master/tanks` | 201 | TankNozzleInput; admin | {tank} |
| PATCH | `/api/master/tanks/:tank/active` | 200 | URL-encoded tank name; active:boolean; admin | {saved:true} |

### A.fuel-rates — fuel-rates

Authenticated + fuel-rates page; admin bypass.

Source: [fuelRateRoutes.ts](../server/src/routes/fuelRateRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/fuel-rates` | 200 | None | {rates, currentRates, serverTime} |
| POST | `/api/fuel-rates` | 200 | Changed entries[]: fuelName, rate, optional date (ignored) | {saved:number}; zero when unchanged |
| GET | `/api/fuel-rates/current/:fuelName` | 200 | URL-encoded fuel name | {fuelName, rate}; 404 if absent |
| PATCH | `/api/fuel-rates/:id` | 200 | rate, reason | {saved:true} |

### A.contractors — contractors

Authenticated + contractors page; admin bypass.

Source: [contractorRoutes.ts](../server/src/routes/contractorRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/contractors` | 200 | None | {contractors, vehicles, fuelNames, payments} |
| POST | `/api/contractors` | 201 | name, contact; optional profile/fuelDiscounts | {id} |
| POST | `/api/contractors/vehicles` | 200 | contractorId, vehicleNumber, driverName, driverContact | {saved:true} |
| POST | `/api/contractors/payments` | 200 | contractorId, amount, paymentMode, optional reference | {saved:true} |
| POST | `/api/contractors/driver-credits` | 200 | Legacy driver-credit structure; calculated rate/discount/totals are server-owned | {saved:true}; separate compatibility table |
| GET | `/api/contractors/ledger` | 200 | ?contractorId optional | {entries, summaries}; summaries cover all contractors |
| POST | `/api/contractors/ledger` | 201 | Ledger command; credit driver fields; optional paidAmount | Inserted ContractorLedgerEntry |
| PATCH | `/api/contractors/:id` | 200 | name, contact, address, fuel_discounts, reason | {saved:true}; propagates contractor name |
| PATCH | `/api/contractors/vehicles/:id` | 200 | vehicle_number, driver_name, driver_contact, reason | {saved:true} |
| PATCH | `/api/contractors/payments/:id` | 200 | amount, payment_mode, reference, reason | {saved:true}; linked debit updated |
| PATCH | `/api/contractors/ledger/:id` | 200 | Applicable amount/quantity/mode, reference, description, reason | {saved:true}; reject linked payment rows |

### A.payments — payments

Authenticated + payments page; all three roles allowed.

Source: [paymentRoutes.ts](../server/src/routes/paymentRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/payments/machines` | 200 | None | {machines: string[]} from active tank rows |
| GET | `/api/payments` | 200 | None | {entries}; complete persisted collection list |
| POST | `/api/payments` | 200 | entries[] with machine, mode, amount, entered_by, fuel_amounts | {saved:number} |
| PATCH | `/api/payments/:id` | 200 | amount, payment_mode, entered_by, fuel_amounts, reason | {saved:true} |

### A.products — products

Authenticated + products page; all three roles allowed.

Source: [productRoutes.ts](../server/src/routes/productRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/products` | 200 | None | {products} |
| GET | `/api/products/entries` | 200 | None | {entries}; complete sales list |
| POST | `/api/products/entries` | 201 | product_id, quantity, mode | {saved:true} |
| POST | `/api/products` | 201 | sku_code, name, quantity, rate | {product} |
| PATCH | `/api/products/:id` | 200 | sku_code, name, quantity, rate, reason | {product} |
| PATCH | `/api/products/entries/:id` | 200 | product_id, quantity, mode, reason | {saved:true} |

### A.expenses — expenses

Authenticated + expenses page; all three roles allowed.

Source: [expenseRoutes.ts](../server/src/routes/expenseRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/expenses` | 200 | None | {expenses}; complete list |
| POST | `/api/expenses` | 201 | category, description, amount, payment_mode; optional notes | {saved:true} |
| PATCH | `/api/expenses/:id` | 200 | category, description, amount, payment_mode, reason | {saved:true} |

### A.iocl — iocl

Authenticated + iocl page; all three roles allowed.

Source: [ioclRoutes.ts](../server/src/routes/ioclRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/iocl` | 200 | None | {tanks, fuelIn, nozzleReadings, dipRecords, fuelTesting} |
| GET | `/api/iocl/nozzle-batch/context` | 200 | ?date=YYYY-MM-DD&shift=Day or Night | NozzleBatchContext: date, shift, rows |
| POST | `/api/iocl/nozzle-batch` | 201 | requestId, date, shift, entries[{nozzle,current,expectedPrevious}] | {saved:number, replayed:boolean} |
| POST | `/api/iocl/fuel-in` | 201 | shift_date, tank, fuel, qty, purpose; nozzle for Testing | {saved:true} |
| POST | `/api/iocl/nozzle-reading` | 201 | shift_date, optional shift_name, nozzle, current_reading | {saved:true} |
| POST | `/api/iocl/dip` | 201 | shift_date, tank, dip; fuel derived | {saved:true, liters:number} |
| POST | `/api/iocl/testing` | 201 | shift_date, nozzle, qty, optional purpose | {saved:true}; compatibility route |
| POST | `/api/iocl/void/:kind` | 200 | kind fuel-in/testing/nozzle/dip; body id, reason | {voided:true} |
| PATCH | `/api/iocl/:kind/:id` | 200 | Resource correction fields and reason; nozzle optionally accepts original unit_rate | {saved:true} |

### A.reports — reports

Authenticated + reports page; closure also requires manager/admin.

Source: [reportRoutes.ts](../server/src/routes/reportRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/reports/operations` | 200 | ?from=YYYY-MM-DD&to=YYYY-MM-DD | OperationsReport |
| GET | `/api/reports/reconciliation` | 200 | ?date=YYYY-MM-DD&shift=Day or Night | ShiftReconciliation |
| POST | `/api/reports/reconciliation/close` | 200 | date, shift, opening_cash, counted_cash, notes, fingerprint; manager/admin | ShiftReconciliation with saved closure |

### A.shift — shift

Authenticated.

Source: [shiftRoutes.ts](../server/src/routes/shiftRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/shift/current` | 200 | None | {shiftDate, shiftName, timezone} |

### A.users — users

Authenticated admin only.

Source: [userRoutes.ts](../server/src/routes/userRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/users` | 200 | Admin | {users}; public account fields |
| POST | `/api/users` | 201 | username, name, password, role, optional permissions; admin | {user} |
| PATCH | `/api/users/:id` | 200 | Supported user fields, optional password/active; admin | {user} |

### A.audit — audit

Authenticated, then resource/scope-specific page checks.

Source: [auditRoutes.ts](../server/src/routes/auditRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/audit` | 200 | ?path=/resource/id OR ?page=iocl or reports | {entries}; permission-filtered snapshots |

### A.work — work

Authenticated; response tasks filtered by page permission.

Source: [workRoutes.ts](../server/src/routes/workRoutes.ts).

| Method | Path | Success | Query/body | Data on success |
| --- | --- | --- | --- | --- |
| GET | `/api/work/today` | 200 | None | {shift, missingReadings, missingRates, reviews} |

**Coverage:** 55 declared method/path combinations, including health. Parameterized inventory routes cover four kinds. No unlisted DELETE route, general undo route or separate testing page is implied.

**Contract compatibility:** some shared interfaces retain older input fields (for example the legacy SalesEntryInput). The active product-sale service accepts product_id/quantity/mode. Consult the runtime service and the client API adapter together; compile-time interfaces alone do not prove runtime acceptance.

<a id="appendix-b-payload-examples"></a>
## Appendix B — Payload examples

Examples use fictitious names and identifiers. Substitute active master names, real record IDs, a fresh UUID for each new batch and the exact fingerprint returned by the server. These are request bodies, not seeded records. CamelCase and snake_case differ by endpoint and are intentional. Do not replay example writes against live data.

### B.1 Authentication and common envelopes

`POST /api/auth/login`:

```json
{"username":"operator.example","password":"replace-with-the-user-password"}
```

Typical success shape (data keys vary by endpoint):

```json
{"success":true,"data":{"saved":true}}
```

Validation failure:

```json
{"success":false,"error":"Choose a valid payment mode"}
```

Send `Authorization: Bearer <token>` on authenticated calls. Logout succeeds with a message instead of a data payload. See Appendix A for the data returned by each route.

### B.2 Master mapping

`POST /api/master/tanks` (admin):

```json
{
  "tank":"Tank 1","nozzle":"N1","fuel":"MS","machine_no":"1",
  "capacity":20000,"diameter":250,"length":450,"radius":125,"opening_stock":10000
}
```

`PATCH /api/master/tanks/Tank%201/active`:

```json
{"active":false}
```

Archive/restore operates on the tank name and all its nozzle rows. Dimensions here only illustrate the units; validate real installation geometry separately.

### B.3 Machine collection

`POST /api/payments`:

```json
{
  "entries":[
    {"machine":"Machine 1","mode":"cash","amount":1000,"entered_by":"Example Operator","fuel_amounts":{"MS":1000}}
  ]
}
```

Fuel keys must match the chosen machine's active mappings. The server totals the breakdown and assigns current operational date/shift. `entered_by` is salesperson attribution, not a trusted authentication identity. Correction uses `payment_mode`, while create uses `mode`.

### B.4 Fuel rates

`POST /api/fuel-rates`:

```json
{"entries":[{"fuelName":"MS","rate":100,"date":"2026-11-29"}]}
```

The create service uses the current operational date rather than the supplied `date` and captures the change timestamp. The last rate continues until changed; an unchanged save is skipped. A rate-history correction uses the record ID and reason and leaves already saved transaction prices unchanged:

```json
{"rate":101,"reason":"Corrected entered pump rate"}
```

### B.5 Products and paid sales

`POST /api/products`:

```json
{"sku_code":"OIL-001","name":"Example Engine Oil","quantity":20,"rate":75}
```

`POST /api/products/entries`:

```json
{"product_id":1,"quantity":2,"mode":"upi"}
```

The server calculates amount (150 with this price) and saves the unit rate. Stock must be sufficient. Product correction supplies catalogue fields and a reason; sale correction supplies product ID, quantity, mode and reason.

### B.6 Contractor registration, vehicle and payment

`POST /api/contractors`:

```json
{
  "name":"Example Transport","contact":"9000000000","address":"Example address",
  "fuelDiscounts":{"MS":2}
}
```

`POST /api/contractors/vehicles`:

```json
{
  "contractorId":"CON0001","vehicleNumber":"MH12AB1234",
  "driverName":"Example Driver","driverContact":"9000000001"
}
```

`POST /api/contractors/payments`:

```json
{"contractorId":"CON0001","amount":200,"paymentMode":"upi","reference":"Example receipt"}
```

The server resolves the canonical contractor name and current date/shift. Vehicle creation does not require a client-provided contractor name.

### B.7 Fuel credit with partial receipt

`POST /api/contractors/ledger`:

```json
{
  "contractorId":"CON0001","entryType":"credit","category":"fuel",
  "fuelName":"MS","itemName":"MS","quantity":10,"amount":980,
  "paidAmount":200,"paymentMode":"upi","vehicleNumber":"MH12AB1234",
  "driverName":"Example Driver","driverContact":"9000000001",
  "reference":"Example issue","description":"Fuel issued on account"
}
```

With rate 100 and discount 2/litre, the server calculates final amount 980 and total discount 20. Credit 980 plus receipt/debit 200 results in net added balance 780. The submitted amount does not override the fuel calculation. The payment and linked debit are part of the same transaction.

A direct non-fuel ledger entry uses `entryType`, category, positive amount and required credit driver fields; it does not automatically become a paid product sale. Legacy `/driver-credits` accepts a separate compatibility structure (see `issueDriverCredit` in contractorService); prefer the ledger for current accounting.

### B.8 Fuel-In Purchase and Testing

`POST /api/iocl/fuel-in` purchase:

```json
{"shift_date":"2026-11-29","tank":"Tank 1","fuel":"MS","qty":1000,"purpose":"Purchase","invoice_no":"EXAMPLE-001"}
```

Testing through the same route:

```json
{"shift_date":"2026-11-29","tank":"Tank 1","fuel":"MS","qty":5,"purpose":"Testing","nozzle":"N1"}
```

Testing writes a `fuel_testing` row. Fuel-In dates are validated; current-date entries receive the current shift and other dates default to Day. The optional input shift does not override this service policy.

### B.9 Meter batch

First call `GET /api/iocl/nozzle-batch/context?date=2026-11-29&shift=Night` and use its previous values. Then `POST /api/iocl/nozzle-batch`:

```json
{
  "requestId":"8fd4d7e1-2a30-4e84-aabe-a935cdd6f941",
  "date":"2026-11-29","shift":"Night",
  "entries":[{"nozzle":"N1","current":110,"expectedPrevious":100}]
}
```

```json
{"success":true,"data":{"saved":1,"replayed":false}}
```

Exact retry of the same request/operator returns `replayed:true`. Never reuse a UUID for an edited batch. A stale baseline rejects the command rather than silently changing sold quantity.

Compatibility single reading, `POST /api/iocl/nozzle-reading`:

```json
{"shift_date":"2026-11-29","shift_name":"Night","nozzle":"N1","current_reading":110}
```

### B.10 Dip, expense and corrections

`POST /api/iocl/dip` (API dip in millimetres; the UI accepts centimetres and converts before submitting):

```json
{"shift_date":"2026-11-29","tank":"Tank 1","fuel":"MS","dip":100}
```

`POST /api/expenses`:

```json
{"category":"Maintenance","description":"Example repair","amount":250,"payment_mode":"cash"}
```

`PATCH /api/expenses/1`:

```json
{"category":"Maintenance","description":"Corrected repair entry","amount":225,"payment_mode":"cash","reason":"Verified original receipt"}
```

`PATCH /api/iocl/nozzle/1`:

```json
{"current_reading":109,"reason":"Verified meter photograph"}
```

`POST /api/iocl/void/testing`:

```json
{"id":1,"reason":"Duplicate testing entry"}
```

For a missing or incorrect saved nozzle price, include `unit_rate` with the original price and a reason in the same correction request. A later master rate does not automatically fill an unpriced entry.

Correction bodies are validated by resource-specific schemas; they are not universal JSON merge patches. Generic expense/payment/contractor/vehicle corrections require their declared complete editable fields. Dates and identities are usually fixed. Ledger corrections linked to a payment must go through that payment. Audit actor fields always come from authentication.

### B.11 Shift closure

Read `/api/reports/reconciliation?date=2026-11-29&shift=Night`; review figures and copy its `fingerprint` into `POST /api/reports/reconciliation/close`:

```json
{
  "date":"2026-11-29","shift":"Night","opening_cash":1000,"counted_cash":1750,
  "notes":"Reviewed variance against receipt book",
  "fingerprint":"replace-with-the-exact-returned-fingerprint"
}
```

The illustrative fingerprint is deliberately a placeholder. Opening float is supplied with every review and included in the stored snapshot, not an independently maintained carried-forward cash balance.

### B.12 Managed user

`POST /api/users` (admin):

```json
{
  "username":"operator.example","name":"Example Operator",
  "password":"replace-with-a-strong-user-password","role":"salesman",
  "permissions":["payments","products","expenses","iocl"]
}
```

`PATCH /api/users/1` accepts the update schema, including password/role/permissions/active as supported by userService. User creation/update do not return password hashes. Admin safeguards prevent self-deactivation and removing the last active admin in ordinary service checks.

<a id="appendix-c-complete-database-dictionary"></a>
## Appendix C — Complete database dictionary

Derived from [migrate.ts](../server/src/database/migrate.ts), merging CREATE TABLE declarations and additive ADD COLUMN declarations. SQL defaults, nullability, inline checks and FKs are preserved verbatim below. This describes the intended schema produced by the repository, not a live information_schema inspection of a deployed database. SERIAL/BIGSERIAL imply PostgreSQL sequences. A column without NOT NULL/PRIMARY KEY is nullable unless another constraint says otherwise.

No column comments or meanings beyond the source are invented. JSONB payloads follow the domain descriptions above; important examples are permissions arrays, fuel-to-amount/discount objects, audit snapshots and full closure snapshots.

### C.1 `fuel_master`

Compatibility fuel projection populated from master data.

| Column | Final SQL declaration |
| --- | --- |
| `name` | `VARCHAR(50) PRIMARY KEY` |
| `display_order` | `INTEGER NOT NULL DEFAULT 0` |
| `active` | `BOOLEAN DEFAULT TRUE` |

### C.2 `app_users`

Authentication records, role and page permissions; never return password_hash to the browser.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `username` | `VARCHAR(100) UNIQUE NOT NULL` |
| `name` | `VARCHAR(100) NOT NULL` |
| `password_hash` | `TEXT NOT NULL` |
| `role` | `VARCHAR(20) NOT NULL CHECK (role IN ('salesman', 'manager', 'admin'))` |
| `active` | `BOOLEAN DEFAULT TRUE` |
| `permissions` | `JSONB NOT NULL DEFAULT '[]'::jsonb` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |

### C.3 `fuel_rates`

Effective-date fuel prices; same-fuel same-date rows are permitted.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `date` | `DATE NOT NULL` |
| `fuel_name` | `VARCHAR(50) NOT NULL` |
| `rate` | `DECIMAL(10,2) NOT NULL` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |
| `effective_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` |

### C.4 `contractor_master`

Contractor profile and per-fuel discount mapping.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `VARCHAR(20) PRIMARY KEY` |
| `name` | `VARCHAR(100) NOT NULL` |
| `contact` | `VARCHAR(15)` |
| `email` | `VARCHAR(100)` |
| `company` | `VARCHAR(100)` |
| `address` | `TEXT` |
| `gst` | `VARCHAR(15)` |
| `offer_per_litre` | `DECIMAL(10,2) DEFAULT 0` |
| `fuel_discounts` | `JSONB NOT NULL DEFAULT '{}'::jsonb` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |

### C.5 `contractor_vehicles`

Registered vehicle/driver snapshots; contractor_id is nullable at schema level.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `contractor_id` | `VARCHAR(20) REFERENCES contractor_master(id)` |
| `contractor_name` | `VARCHAR(100)` |
| `vehicle_number` | `VARCHAR(20)` |
| `driver_name` | `VARCHAR(100)` |
| `driver_contact` | `VARCHAR(15)` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |

### C.6 `contractor_payments`

Receipts linked to ledger debit entries by payment_id.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `contractor_id` | `VARCHAR(20)` |
| `contractor_name` | `VARCHAR(100)` |
| `shift_date` | `DATE` |
| `amount` | `DECIMAL(12,2)` |
| `payment_mode` | `VARCHAR(50)` |
| `reference` | `VARCHAR(100)` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |
| `user_email` | `VARCHAR(100)` |
| `shift_name` | `VARCHAR(10)` |

### C.7 `contractor_driver_credit`

Legacy separate driver-credit storage; not the current ledger balance source.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `contractor_id` | `VARCHAR(20)` |
| `contractor_name` | `VARCHAR(100)` |
| `vehicle_number` | `VARCHAR(20)` |
| `driver_name` | `VARCHAR(100)` |
| `driver_contact` | `VARCHAR(15)` |
| `shift_date` | `DATE` |
| `credit_type` | `VARCHAR(20)` |
| `cash_amount` | `DECIMAL(12,2)` |
| `cash_remark` | `TEXT` |
| `fuel_name` | `VARCHAR(20)` |
| `fuel_qty` | `DECIMAL(10,2)` |
| `fuel_rate` | `DECIMAL(12,2)` |
| `fuel_amount` | `DECIMAL(12,2)` |
| `offer_per_litre` | `DECIMAL(10,2)` |
| `discount_amount` | `DECIMAL(12,2)` |
| `final_credit_amount` | `DECIMAL(12,2)` |
| `user_email` | `VARCHAR(100)` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |
| `shift_name` | `VARCHAR(10)` |

### C.8 `machines`

Compatibility machine-name projection.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `machine_name` | `VARCHAR(100) UNIQUE` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |

### C.9 `payments`

Machine/fuel-breakdown collection receipts.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `timestamp` | `TIMESTAMP DEFAULT NOW()` |
| `shift_date` | `DATE` |
| `machine` | `VARCHAR(100)` |
| `payment_mode` | `VARCHAR(50)` |
| `amount` | `DECIMAL(12,2)` |
| `reference` | `VARCHAR(100)` |
| `entered_by` | `VARCHAR(100)` |
| `fuel_amounts` | `JSONB NOT NULL DEFAULT '{}'::jsonb` |
| `shift_name` | `VARCHAR(10)` |

### C.10 `products`

SKU catalogue with mutable available quantity and current rate.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `name` | `VARCHAR(100)` |
| `pack_size` | `VARCHAR(50)` |
| `sku_code` | `VARCHAR(50)` |
| `quantity` | `NUMERIC(12,2) NOT NULL DEFAULT 0` |
| `rate` | `NUMERIC(12,2) NOT NULL DEFAULT 0` |

### C.11 `sales_entries`

Paid product sales with nullable legacy product identity and saved rate.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE` |
| `product_name` | `VARCHAR(100)` |
| `pack_size` | `VARCHAR(50)` |
| `quantity` | `DECIMAL(10,2)` |
| `amount` | `DECIMAL(12,2)` |
| `mode` | `VARCHAR(50)` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |
| `product_id` | `INTEGER REFERENCES products(id)` |
| `unit_rate` | `NUMERIC(12,4)` |
| `shift_name` | `VARCHAR(10)` |

### C.12 `expenses`

Entered operational expenses.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE` |
| `category` | `VARCHAR(100)` |
| `description` | `TEXT` |
| `amount` | `DECIMAL(12,2)` |
| `payment_mode` | `VARCHAR(50)` |
| `notes` | `TEXT` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |
| `shift_name` | `VARCHAR(10)` |

### C.13 `master_tanks`

Per-nozzle mappings with duplicated tank baseline/dimensions.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `tank` | `VARCHAR(100)` |
| `capacity` | `INTEGER` |
| `diameter` | `DECIMAL(10,2)` |
| `length` | `DECIMAL(10,2)` |
| `radius` | `DECIMAL(10,2)` |
| `nozzle` | `VARCHAR(50) UNIQUE` |
| `fuel` | `VARCHAR(50)` |
| `opening_stock` | `INTEGER DEFAULT 0` |
| `machine_no` | `VARCHAR(50)` |
| `active` | `BOOLEAN NOT NULL DEFAULT TRUE` |

### C.14 `fuel_in`

Purchased fuel receipts; Testing commands are stored in fuel_testing.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE` |
| `tank` | `VARCHAR(100)` |
| `fuel` | `VARCHAR(50)` |
| `qty` | `DECIMAL(10,2)` |
| `purpose` | `VARCHAR(50)` |
| `invoice_no` | `VARCHAR(100)` |
| `nozzle` | `VARCHAR(50)` |
| `timestamp` | `TIMESTAMP DEFAULT NOW()` |
| `shift_name` | `VARCHAR(10)` |

### C.15 `nozzle_readings`

Cumulative meter readings and recalculated chronological deltas.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE` |
| `tank` | `VARCHAR(100)` |
| `fuel` | `VARCHAR(50)` |
| `nozzle` | `VARCHAR(50)` |
| `current_reading` | `DECIMAL(12,2)` |
| `previous_reading` | `DECIMAL(12,2) DEFAULT 0` |
| `sale_qty` | `DECIMAL(12,2)` |
| `timestamp` | `TIMESTAMP DEFAULT NOW()` |
| `batch_id` | `UUID REFERENCES nozzle_reading_batches(request_id)` |
| `shift_name` | `VARCHAR(10)` |
| `unit_rate` | `NUMERIC(12,4)` |
| `fuel_rate_id` | `INTEGER REFERENCES fuel_rates(id)` |
| `pricing_captured_at` | `TIMESTAMPTZ` |

### C.16 `dip_records`

Physical dip and calculated litres.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE` |
| `tank` | `VARCHAR(100)` |
| `fuel` | `VARCHAR(50)` |
| `dip` | `DECIMAL(5,2)` |
| `liters` | `DECIMAL(12,2)` |
| `timestamp` | `TIMESTAMP DEFAULT NOW()` |
| `shift_name` | `VARCHAR(10)` |

### C.17 `contractor_ledger`

Current credit/debit accounting source, including linked payment debits.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `contractor_id` | `VARCHAR(20) NOT NULL` |
| `contractor_name` | `VARCHAR(100) NOT NULL` |
| `shift_date` | `DATE NOT NULL` |
| `entry_type` | `VARCHAR(10) NOT NULL CHECK (entry_type IN ('credit', 'debit'))` |
| `category` | `VARCHAR(20) NOT NULL CHECK (category IN ('cash', 'fuel', 'lube'))` |
| `item_name` | `VARCHAR(100)` |
| `quantity` | `DECIMAL(12,2)` |
| `rate` | `DECIMAL(12,2)` |
| `amount` | `DECIMAL(12,2) NOT NULL` |
| `reference` | `VARCHAR(100)` |
| `description` | `TEXT` |
| `created_at` | `TIMESTAMP DEFAULT NOW()` |
| `vehicle_number` | `VARCHAR(20)` |
| `driver_name` | `VARCHAR(100)` |
| `driver_contact` | `VARCHAR(20)` |
| `discount_amount` | `NUMERIC(12,2) NOT NULL DEFAULT 0` |
| `payment_mode` | `VARCHAR(50)` |
| `payment_id` | `INTEGER UNIQUE REFERENCES contractor_payments(id)` |
| `shift_name` | `VARCHAR(10)` |
| `gross_rate` | `NUMERIC(12,4)` |
| `discount_per_litre` | `NUMERIC(12,4)` |

### C.18 `fuel_testing`

Fuel used for testing/calibration.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE NOT NULL` |
| `tank` | `VARCHAR(100) NOT NULL` |
| `fuel` | `VARCHAR(50) NOT NULL` |
| `nozzle` | `VARCHAR(50) NOT NULL` |
| `qty` | `DECIMAL(12,2) NOT NULL CHECK (qty > 0)` |
| `purpose` | `VARCHAR(200)` |
| `timestamp` | `TIMESTAMP DEFAULT NOW()` |
| `shift_name` | `VARCHAR(10)` |

### C.19 `nozzle_reading_batches`

Durable request receipts for idempotent nozzle batches.

| Column | Final SQL declaration |
| --- | --- |
| `request_id` | `UUID PRIMARY KEY` |
| `payload_hash` | `TEXT NOT NULL` |
| `shift_date` | `DATE NOT NULL` |
| `shift_name` | `VARCHAR(10) NOT NULL` |
| `entered_by` | `INTEGER NOT NULL` |
| `saved` | `INTEGER NOT NULL` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` |

### C.20 `correction_history`

Before/after correction and closure snapshots; BIGSERIAL IDs may serialize as strings.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `BIGSERIAL PRIMARY KEY` |
| `entity_type` | `VARCHAR(50) NOT NULL` |
| `entity_id` | `VARCHAR(100) NOT NULL` |
| `original_value` | `JSONB` |
| `corrected_value` | `JSONB` |
| `actor_id` | `INTEGER NOT NULL` |
| `actor_name` | `VARCHAR(100) NOT NULL` |
| `reason` | `VARCHAR(500) NOT NULL` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` |

### C.21 `shift_closures`

Latest saved review/revision per operational date/shift.

| Column | Final SQL declaration |
| --- | --- |
| `id` | `SERIAL PRIMARY KEY` |
| `shift_date` | `DATE NOT NULL` |
| `shift_name` | `VARCHAR(10) NOT NULL CHECK (shift_name IN ('Day','Night'))` |
| `snapshot` | `JSONB NOT NULL` |
| `fingerprint` | `TEXT NOT NULL` |
| `counted_cash` | `NUMERIC(14,2) NOT NULL` |
| `notes` | `VARCHAR(1000) NOT NULL DEFAULT ''` |
| `closed_by` | `INTEGER NOT NULL` |
| `closed_by_name` | `VARCHAR(100) NOT NULL` |
| `closed_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` |
| `revision` | `INTEGER NOT NULL DEFAULT 1` |

Table-level constraints:

- `UNIQUE(shift_date,shift_name)`

### C.22 Explicit indexes

Primary-key and UNIQUE column/table constraints also create PostgreSQL indexes; the list below contains explicit CREATE INDEX statements only.

```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_sku ON products (sku_code);
CREATE INDEX IF NOT EXISTS idx_correction_entity ON correction_history(entity_type,entity_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_rates_date ON fuel_rates(date);
CREATE INDEX IF NOT EXISTS idx_contractor_payments_cid ON contractor_payments(contractor_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(shift_date);
CREATE INDEX IF NOT EXISTS idx_sales_entries_date ON sales_entries(shift_date);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_in_date ON fuel_in(shift_date);
CREATE INDEX IF NOT EXISTS idx_nozzle_readings_date ON nozzle_readings(shift_date);
CREATE INDEX IF NOT EXISTS idx_nozzle_readings_nozzle ON nozzle_readings(nozzle, shift_date);
CREATE INDEX IF NOT EXISTS idx_dip_records_date ON dip_records(shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_testing_date ON fuel_testing(shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_testing_tank_date ON fuel_testing(tank, shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_rates_effective ON fuel_rates(fuel_name,date DESC,effective_at DESC,id DESC);
```

**Dictionary coverage:** 21 tables, 204 final columns, and 14 explicit indexes.

### C.23 Data compatibility and backfills

- Missing product SKU becomes SKU-<id>; existing non-null SKU values remain.
- Missing sale unit_rate is calculated from amount/quantity where quantity is positive; legacy product_id remains nullable.
- Contractor payments with positive amount and non-null contractor/date backfill debit ledger rows with unique payment_id conflict handling.
- One-time nozzle pricing backfill selects the original saved-time rate, capped at the shift boundary, excluding rate rows created after the reading. Audited later rate corrections are replayed back to their earlier value when available. `pricing_captured_at` prevents later migrations from repricing saved or explicitly unpriced readings. Missing/unaudited overwritten original prices may require source evidence and explicit correction.
- Legacy effective_at is initialized from created_at using the database session time zone, with a date fallback; original TIMESTAMP values lack their own zone. New changes store TIMESTAMPTZ directly.
- Existing fuel-credit gross/discount-per-litre snapshots are derived once from saved net rate/discount/quantity; original saved amounts are retained.
- Existing closure fingerprints may need one re-review after snapshot columns/fingerprint inputs change. Saved closure/audit snapshots remain available.
- Eligible dip litres are recalculated from current stored master geometry and millimetre conversion on migration runs.
- Added operational shift_name columns are nullable. Reconciliation and meter chronology treat legacy null as Day; a closure explanation is required when included source rows lack a shift.
- No global migration revision, universal updated_at, delete-cascade policy, or DB-enforced tenant boundary is created.

<a id="appendix-d-dependencies-and-source-references"></a>
## Appendix D — Dependencies and source references

### D.1 Declared and locked direct dependencies

Resolved versions below are from this workspace lockfile, not a claim about the newest upstream release. A missing root node_modules lock entry is shown explicitly; workspace-specific entries are checked as a fallback. Development type packages are included for reproducibility.

| Workspace | Kind | Package | Declared range | Lockfile resolution |
| --- | --- | --- | --- | --- |
| server | dependencies | `express` | `^4.18.2` | 4.22.3 |
| server | dependencies | `pg` | `^8.11.3` | 8.23.1 |
| server | dependencies | `cors` | `^2.8.5` | 2.8.6 |
| server | dependencies | `dotenv` | `^16.4.5` | 16.6.1 |
| server | dependencies | `zod` | `^3.23.0` | 3.25.76 |
| server | dependencies | `bcryptjs` | `^2.4.3` | 2.4.3 |
| server | dependencies | `jsonwebtoken` | `^9.0.2` | 9.0.3 |
| server | devDependencies | `typescript` | `^5.4.0` | 5.9.3 |
| server | devDependencies | `tsx` | `^4.7.0` | 4.23.15 |
| server | devDependencies | `@types/express` | `^4.17.21` | 4.17.25 |
| server | devDependencies | `@types/pg` | `^8.11.0` | 8.23.1 |
| server | devDependencies | `@types/cors` | `^2.8.17` | 2.8.19 |
| server | devDependencies | `@types/bcryptjs` | `^2.4.6` | 2.4.6 |
| server | devDependencies | `@types/jsonwebtoken` | `^9.0.6` | 9.0.10 |
| server | devDependencies | `@types/node` | `^20.11.0` | 20.19.43 |
| client | dependencies | `react` | `^18.3.1` | 18.3.1 |
| client | dependencies | `react-dom` | `^18.3.1` | 18.3.1 |
| client | dependencies | `react-router-dom` | `^6.26.0` | 6.30.6 |
| client | dependencies | `@tanstack/react-query` | `^5.51.0` | 5.108.4 |
| client | dependencies | `axios` | `^1.7.2` | 1.21.1 |
| client | devDependencies | `typescript` | `^5.4.0` | 5.9.3 |
| client | devDependencies | `vite` | `^5.4.0` | 5.4.21 |
| client | devDependencies | `@vitejs/plugin-react` | `^4.3.1` | 4.7.0 |
| client | devDependencies | `tailwindcss` | `^3.4.10` | 3.4.19 |
| client | devDependencies | `postcss` | `^8.4.41` | 8.5.34 |
| client | devDependencies | `autoprefixer` | `^10.4.20` | 10.7.1 |
| client | devDependencies | `@types/react` | `^18.3.4` | 18.3.32 |
| client | devDependencies | `@types/react-dom` | `^18.3.0` | 18.3.7 |
| client | devDependencies | `@types/node` | `^20.11.0` | 20.19.43 |
| shared | devDependencies | `typescript` | `^5.4.0` | 5.9.3 |

### D.2 Source map

| Responsibility | Source |
| --- | --- |
| Entrypoint and routing | [server/src/index.ts](../server/src/index.ts) |
| Environment and database type parsers | [server/src/config/index.ts](../server/src/config/index.ts) |
| Schema and backfills | [server/src/database/migrate.ts](../server/src/database/migrate.ts) |
| CSV and baseline seed | [server/src/database/seed.ts](../server/src/database/seed.ts) |
| Authentication and page gates | [server/src/middleware/authMiddleware.ts](../server/src/middleware/authMiddleware.ts) |
| Operational-date calculation | [server/src/utils/date.ts](../server/src/utils/date.ts) |
| Generic correction validation/transactions | [server/src/utils/corrections.ts](../server/src/utils/corrections.ts) |
| Authenticated audit helper | [server/src/utils/audit.ts](../server/src/utils/audit.ts) |
| Tank/nozzle rules | [server/src/services/tankMasterService.ts](../server/src/services/tankMasterService.ts) |
| Tank projection SQL | [server/src/models/tankMasterModel.ts](../server/src/models/tankMasterModel.ts) |
| Collection validation | [server/src/services/paymentService.ts](../server/src/services/paymentService.ts) |
| Effective fuel-rate behavior | [server/src/services/fuelRateService.ts](../server/src/services/fuelRateService.ts) |
| Product stock and sale transactions | [server/src/services/productService.ts](../server/src/services/productService.ts) |
| Contractor rules | [server/src/services/contractorService.ts](../server/src/services/contractorService.ts) |
| Contractor SQL and payment linkage | [server/src/models/contractorModel.ts](../server/src/models/contractorModel.ts) |
| Inventory entry and dip geometry | [server/src/services/ioclService.ts](../server/src/services/ioclService.ts) |
| Inventory corrections | [server/src/services/inventoryCorrectionService.ts](../server/src/services/inventoryCorrectionService.ts) |
| Batch chronology and idempotency | [server/src/services/nozzleBatchService.ts](../server/src/services/nozzleBatchService.ts) |
| Applicable entry-price cutoff | [server/src/services/fuelPricing.ts](../server/src/services/fuelPricing.ts) |
| Historical rate correction recovery SQL | [server/src/models/fuelRateSql.ts](../server/src/models/fuelRateSql.ts) |
| Aggregate read-only price audit | [server/scripts/auditPriceHistory.ts](../server/scripts/auditPriceHistory.ts) |
| Operations report implementation | [server/src/services/reportService.ts](../server/src/services/reportService.ts) |
| Reconciliation and closure | [server/src/services/reconciliationService.ts](../server/src/services/reconciliationService.ts) |
| User lifecycle | [server/src/services/userService.ts](../server/src/services/userService.ts) |
| Today work checklist API | [server/src/routes/workRoutes.ts](../server/src/routes/workRoutes.ts) |
| Audit read scope | [server/src/routes/auditRoutes.ts](../server/src/routes/auditRoutes.ts) |
| Shared domain types | [shared/types/index.ts](../shared/types/index.ts) |
| Provider and query defaults | [client/src/main.tsx](../client/src/main.tsx) |
| Protected routes | [client/src/App.tsx](../client/src/App.tsx) |
| Browser auth lifecycle | [client/src/context/AuthContext.tsx](../client/src/context/AuthContext.tsx) |
| API client/adapters | [client/src/services/api.ts](../client/src/services/api.ts) |
| Query/mutation hooks | [client/src/hooks/index.ts](../client/src/hooks/index.ts) |
| Draft hook | [client/src/hooks/useDraftState.ts](../client/src/hooks/useDraftState.ts) |
| Draft serialization/scoping | [client/src/services/drafts.ts](../client/src/services/drafts.ts) |
| Table filtering/pagination | [client/src/components/ui/Table.tsx](../client/src/components/ui/Table.tsx) |
| CSV/history helpers | [client/src/services/history.ts](../client/src/services/history.ts) |
| Validated forms | [client/src/components/ui/ValidatedForm.tsx](../client/src/components/ui/ValidatedForm.tsx) |
| Correction dialog | [client/src/components/ui/Correction.tsx](../client/src/components/ui/Correction.tsx) |
| Nozzle batch UI | [client/src/components/ui/NozzleBatch.tsx](../client/src/components/ui/NozzleBatch.tsx) |
| Reconciliation UI | [client/src/components/ui/ShiftReconciliation.tsx](../client/src/components/ui/ShiftReconciliation.tsx) |
| Contractor account and print portal | [client/src/pages/ContractorAccount.tsx](../client/src/pages/ContractorAccount.tsx) |
| Responsive/print styles | [client/src/index.css](../client/src/index.css) |
| Development proxy | [client/vite.config.ts](../client/vite.config.ts) |
| Integration regression runner | [server/tests/workflows.ts](../server/tests/workflows.ts) |
| Historical-price regression scenarios | [server/tests/priceHistory.ts](../server/tests/priceHistory.ts) |
| Dependency lock | [package-lock.json](../package-lock.json) |

### D.3 Baseline source fingerprints

Hashes identify selected files reviewed for this document. They are not signatures or a security integrity guarantee. Refresh them when revising this reference after implementation changes.

| File | SHA-256 |
| --- | --- |
| `server/src/index.ts` | `b5c9812f266a41cf8a9f7f3ddb5f92bf1004fbe32f66fdc6173e71495ee2daa0` |
| `server/src/database/migrate.ts` | `8a143192ec0fd54e7e1c039f10dfd26c360d33ec3b11408c5e5d111bbbfce62b` |
| `server/src/services/nozzleBatchService.ts` | `36c078238891dcaf9fe7f00dde7696dc616a096799e8f6e3ee9ff8c0c35aff20` |
| `server/src/services/reconciliationService.ts` | `b2fcb704474651e4338043c91b8d8e7110444d7007d64d2b009423b624ca37ec` |
| `shared/types/index.ts` | `1c439d9fe2f1e758934dff108dffbcb70cff3ef96a04a39b8ebef8b687a1a1f9` |
| `package-lock.json` | `02979591cf73295e0080382da2a65f8e99f6464f3db5895872722fb1526f2988` |
