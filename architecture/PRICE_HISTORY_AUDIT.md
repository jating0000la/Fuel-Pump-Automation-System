# Fuel Rate and Contractor Discount History Audit

**Date:** 29 November 2026 (Asia/Kolkata)  
**Scope:** Source review, regression tests and a read-only audit of the configured local database.  
**Local data checked:** 29 November 2026, 23:33 IST.  
**Checks:** npm run build — PASS; npm test — PASS; npm run audit:prices — PASS.  
**Result:** Historical transaction pricing is now saved and reused; changes to master prices/discounts affect subsequent entries.

अब contractor का discount ₹1/L से ₹0.50/L करने पर नई credit entry पर ₹0.50/L लगेगा। पुरानी entry का discount, net rate और amount अपने पुराने हिसाब से रहेगा। Fuel rate रोज भरना जरूरी नहीं है: आखिरी लागू rate बदलाव होने तक चलता रहेगा।

## Findings and changes

| Area | Audit finding | Implemented behavior |
| --- | --- | --- |
| Contractor ledger | Existing entries already stored net rate, discount total and final amount. Master changes did not recalculate those amounts. | Added explicit gross-rate and per-litre discount snapshots. Quantity corrections reuse the original per-litre figures. Contractor discount is read under a shared row lock inside the save transaction. |
| Fuel reports | Reports previously joined the latest fuel-rate row for the operational date. A same-day rate change or history correction could reprice earlier nozzle sales. | Each nozzle reading now saves unit_rate, optional source rate ID and pricing capture time. Operations reports and reconciliation sum saved prices. |
| Same-day rate changes | Operational date alone could not distinguish before/after a change. | Rate changes have effective_at. Current transactions use the latest applicable change; earlier saved entries keep their price. |
| Carry-forward | Lookups already accepted an earlier effective date; there was no daily expiry. | Retained carry-forward everywhere and added regression checks. Unchanged saves do not create duplicate history. Only changed fuels need entry. |
| Rate correction | Editing history could change old report totals/fingerprints. | Saved transactions do not change. Historical-time lookups recover the earlier rate from correction audit when available. To repair a transaction itself, use its explicit correction and reason. |
| Nozzle quantity correction | A changed meter affects later quantity deltas. | Recalculation retains each affected row's saved unit price. An explicit price correction is independently audited. |
| Product sales | Current product sales saved their unit rate. A legacy sale without product_id could use the current price during correction. | Same product retains original price; legacy matching item name/pack also retains its original rate. A new sale uses the current catalogue price. |
| Legacy driver credit | Compatibility endpoint accepted client-calculated fuel/discount/final totals. | Server now calculates and saves the price/discount/amount itself; later master changes leave it unchanged. It remains separate from current ledger accounting. |
| Collections and expenses | Monetary values are entered receipts/expenses, not fuel-price-derived sale values. | Existing saved amounts remain authoritative. Fuel master/rate changes do not recalculate them. |
| Purchase/testing/dip | These record physical movements or measurements rather than fuel sale revenue. | No current fuel-price join is introduced into these quantities/stock calculations. |
| Shift closure | Mutable rate history participated in fingerprints. | Fingerprints use transaction rows with their saved prices. A new master rate alone leaves a closed review unchanged; a transaction correction can require re-review. |

## Worked example

Assume fuel is ₹100/L and a contractor takes 10 litres:

| Entry time | Applicable discount | Net rate | Discount amount | Final amount |
| --- | --- | --- | --- | --- |
| Before master change | ₹1/L | ₹99/L | ₹10 | ₹990 |
| After discount becomes ₹0.50/L | ₹0.50/L | ₹99.50/L | ₹5 | ₹995 |
| After fuel becomes ₹101/L | ₹0.50/L | ₹100.50/L | ₹5 | ₹1,005 |

The first row stays ₹990. If its quantity is explicitly corrected to 20 litres, its saved ₹99 net rate and ₹1/L discount produce ₹1,980 final amount and ₹20 discount. It does not use the newer ₹0.50 discount.

For fuel meters, a 10-litre saved sale at ₹100 stays ₹1,000 after a new ₹101 rate. The next 10-litre sale is ₹1,010. Reports add the two saved valuations rather than applying ₹101 to all 20 litres.

## Read-only local database check

The audit returns counts, not personal details, and uses a repeatable-read read-only transaction. The checked database is the one configured for this workspace; this is not a claim about an independently hosted production database.

| Check | Observed result |
| --- | --- |
| Nozzle records | 2 |
| Nozzle records with pricing capture marker | 2 |
| Captured nozzle records without a saved price | **2 — original price needs verification/correction** |
| Date-only lookup versus original-time lookup differences | 0 |
| Missing nozzle shift labels | 0 |
| Contractor fuel-credit records | 0 |
| Product sale records | 0 |

There are no contractor/product transaction rows in this local dataset on which to prove historical behavior, so those cases are verified in the isolated regression fixtures instead. The two unpriced nozzle entries were not assigned a guessed rate. Use **IOCL Inventory → Nozzle Readings → Correct → Original Fuel Rate**, with a reason and the verified original price.

Repeat the aggregate check from the repository root:

```powershell
npm run audit:prices
```

This command does not run application startup, migrations or seeds. It prints aggregate results only. Differences between old transaction prices and current master prices can be legitimate history; they are not instructions to overwrite old values.

## Legacy-data migration

- New columns are additive: fuel_rates.effective_at; nozzle_readings.unit_rate/fuel_rate_id/pricing_captured_at; contractor_ledger.gross_rate/discount_per_litre.
- For an uncaptured legacy nozzle reading, migration uses its original saved timestamp, capped at the operational shift boundary, and excludes rate rows created after that reading. When rate corrections were audited, the earlier value is recovered from the earliest later correction snapshot.
- A pricing capture marker is written once, including when no original price can be identified. Re-running migration does not replace an existing saved price or silently price an unpriced entry using a later announcement.
- Existing contractor amounts/net rates are retained; missing gross/discount-per-litre fields are derived from their stored financial values.
- Legacy TIMESTAMP fields do not contain their own time zone. Recovery assumes the database session time zone represents their stored wall-clock convention. Imported timestamps with a different convention require review.
- A price overwritten outside audit, absent history or an unknown original transaction time cannot always be reconstructed. Use source evidence and an explicit correction rather than guessing.
- Existing closures may need one re-review when snapshot columns/fingerprint inputs are introduced. Their saved closure/audit snapshots are retained.

The read-only audit command does not apply this migration. Normal application startup runs the migration runner. For a separate deployment, back up the database and review the legacy audit before upgrading the running application.

## Operational boundaries

1. Rates need entry only for an initial setup or actual change. The last applicable rate remains valid across days/shifts.
2. Current transactions use the price/discount applicable when saved. A form preview is not a saved financial record; server calculations are authoritative.
3. A historical nozzle form supplies date/shift, not exact sale time. Its lookup uses that shift's end, capped at now, with audited rate corrections considered as of that boundary.
4. If fuel price changes within a meter interval, record a meter reading at the change to split litres between prices. The system cannot infer that split from a single later cumulative reading.
5. Editing master prices/discounts and correcting an old transaction are different actions. Only the explicit transaction correction changes that transaction's financial values and audit/review state.
6. Other historical-data rules, such as product stock attribution for legacy sales without product IDs or tank dimension/dip changes, are not solved by fuel-price snapshots.

## Verification

`npm run build` verifies TypeScript and the frontend bundle. `npm test` uses a disposable PostgreSQL schema and includes the dedicated [priceHistory.ts](../server/tests/priceHistory.ts) scenarios:

- Last historical rate carries forward without daily entry; unchanged rate save is skipped.
- Contractor discount ₹1/L → ₹0.50/L affects new issues only.
- Quantity correction retains original net rate and per-litre discount.
- Same-day fuel-rate change affects subsequent meter entries only.
- Operations report totals and reconciliation fingerprints remain stable after master-rate changes/corrections.
- Saved closure remains closed after an unrelated later rate correction.
- Historical Day/Night forms exclude rates after their boundary and recover earlier audited values.
- Future-effective rates are excluded from current choices.
- Legacy pricing capture uses original time and survives repeated migrations.
- Missing original rates remain unpriced until an audited transaction correction.
- Legacy driver-credit totals are server calculated; later master discount changes leave them intact.
- Current and matching legacy product sales preserve original rates during correction; new sales use the changed price.

The existing workflow suite also verifies contractor balances, partial payments, permissions, stock transactions, meter-chain corrections, batch retries and audit rollback. No load-test or exhaustive browser-test claim is made.

See [Detailed Technical Architecture](TECHNICAL_ARCHITECTURE.md) for the complete system reference, API catalogue and schema dictionary.
