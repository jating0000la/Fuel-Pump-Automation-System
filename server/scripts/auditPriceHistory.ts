import { pool } from '../src/config';
import { historicalFuelRateSql } from '../src/models/fuelRateSql';

const originalCutoffSql = `LEAST(COALESCE(n.timestamp AT TIME ZONE current_setting('TimeZone'),NOW()),
  ((n.shift_date::timestamp+CASE WHEN COALESCE(n.shift_name,'Day')='Night' THEN INTERVAL '30 hours' ELSE INTERVAL '18 hours' END) AT TIME ZONE 'Asia/Kolkata')-INTERVAL '1 millisecond')`;

// Aggregate read-only audit, compatible with databases before price-snapshot migration.
// Do not print credentials, contractor names, driver details or individual records.
async function main(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const nozzle = (await client.query(`
      SELECT COUNT(*)::int AS records,
        COUNT(*) FILTER (WHERE to_jsonb(n)->>'pricing_captured_at' IS NOT NULL)::int AS snapshot_captured,
        COUNT(*) FILTER (WHERE to_jsonb(n)->>'pricing_captured_at' IS NOT NULL AND to_jsonb(n)->>'unit_rate' IS NULL)::int AS captured_without_price,
        COUNT(*) FILTER (WHERE to_jsonb(n)->>'pricing_captured_at' IS NULL AND original.rate IS NULL)::int AS legacy_without_original_time_rate,
        COUNT(*) FILTER (WHERE original.rate IS DISTINCT FROM date_only.rate)::int AS date_lookup_differs_from_original_time,
        COUNT(*) FILTER (WHERE to_jsonb(n)->>'pricing_captured_at' IS NULL AND original.rate IS DISTINCT FROM date_only.rate)::int AS legacy_date_lookup_differs_from_original_time,
        COUNT(*) FILTER (WHERE n.shift_name IS NULL)::int AS missing_shift_label
      FROM nozzle_readings n
      LEFT JOIN LATERAL (
        SELECT r.rate FROM fuel_rates r WHERE r.fuel_name=n.fuel AND r.date<=n.shift_date
        ORDER BY r.date DESC,r.created_at DESC,r.id DESC LIMIT 1
      ) date_only ON TRUE
      LEFT JOIN LATERAL (
        SELECT ${historicalFuelRateSql(originalCutoffSql)} AS rate FROM fuel_rates r WHERE r.fuel_name=n.fuel AND r.date<=n.shift_date
          AND (r.created_at IS NULL OR n.timestamp IS NULL OR r.created_at<=n.timestamp)
          AND COALESCE((to_jsonb(r)->>'effective_at')::timestamptz,r.created_at AT TIME ZONE current_setting('TimeZone'),(r.date::timestamp+INTERVAL '6 hours') AT TIME ZONE 'Asia/Kolkata')
            <= LEAST(COALESCE(n.timestamp AT TIME ZONE current_setting('TimeZone'),NOW()),
              ((n.shift_date::timestamp+CASE WHEN COALESCE(n.shift_name,'Day')='Night' THEN INTERVAL '30 hours' ELSE INTERVAL '18 hours' END) AT TIME ZONE 'Asia/Kolkata')-INTERVAL '1 millisecond')
        ORDER BY r.date DESC,COALESCE((to_jsonb(r)->>'effective_at')::timestamptz,r.created_at AT TIME ZONE current_setting('TimeZone')) DESC,r.id DESC LIMIT 1
      ) original ON TRUE
    `)).rows[0];
    const contractor = (await client.query(`
      SELECT COUNT(*)::int AS fuel_credit_records,
        COUNT(*) FILTER (WHERE ABS(l.amount-ROUND(l.quantity*l.rate,2))>0.01)::int AS amount_differs_from_saved_quantity_rate,
        COUNT(*) FILTER (WHERE l.quantity IS NULL OR l.quantity<=0 OR l.rate IS NULL)::int AS incomplete_price_inputs,
        COUNT(*) FILTER (WHERE l.quantity>0 AND ABS(l.discount_amount/l.quantity-COALESCE((c.fuel_discounts->>l.item_name)::numeric,0))>0.005)::int AS historical_discount_differs_from_current_master
      FROM contractor_ledger l LEFT JOIN contractor_master c ON c.id=l.contractor_id
      WHERE l.entry_type='credit' AND l.category='fuel'
    `)).rows[0];
    const product = (await client.query(`
      SELECT COUNT(*)::int AS sale_records,
        COUNT(*) FILTER (WHERE s.product_id IS NULL)::int AS legacy_without_product_id,
        COUNT(*) FILTER (WHERE s.unit_rate IS NULL)::int AS missing_saved_rate,
        COUNT(*) FILTER (WHERE s.unit_rate IS NOT NULL AND ABS(s.amount-ROUND(s.quantity*s.unit_rate,2))>0.01)::int AS amount_differs_from_saved_quantity_rate,
        COUNT(*) FILTER (WHERE s.unit_rate IS NOT NULL AND p.id IS NOT NULL AND s.unit_rate<>p.rate)::int AS historical_rate_differs_from_current_catalogue
      FROM sales_entries s LEFT JOIN products p ON p.id=s.product_id
    `)).rows[0];
    await client.query('COMMIT');
    console.log(JSON.stringify({checkedAt:new Date().toISOString(),readOnly:true,nozzle,contractor,product,
      interpretation:'Differences from current master prices/discounts can be expected history. Original-time/date-lookup differences and incomplete inputs require review; this audit never changes records.'},null,2));
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

main().catch(error=>{console.error((error as Error).message);process.exitCode=1;}).finally(()=>pool.end());
