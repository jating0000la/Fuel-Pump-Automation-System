import { pool } from '../config';

interface NumericRow {
  [key: string]: string | number | boolean | null;
}

export async function getTankStocks(from: string, to: string): Promise<NumericRow[]> {
  const result = await pool.query<NumericRow>(
    `WITH tank_master AS (
       SELECT tank, fuel, MAX(capacity) AS capacity, MAX(opening_stock) AS base_stock, BOOL_OR(active) AS active
       FROM master_tanks
       GROUP BY tank, fuel
     ),
     receipts_before AS (
       SELECT tank, SUM(qty) AS qty FROM fuel_in WHERE shift_date < $1 GROUP BY tank
     ),
     receipts_period AS (
       SELECT tank, SUM(qty) AS qty FROM fuel_in WHERE shift_date BETWEEN $1 AND $2 GROUP BY tank
     ),
     sales_before AS (
       SELECT tank, SUM(sale_qty) AS qty FROM nozzle_readings WHERE shift_date < $1 GROUP BY tank
     ),
     sales_period AS (
       SELECT tank, SUM(sale_qty) AS qty FROM nozzle_readings WHERE shift_date BETWEEN $1 AND $2 GROUP BY tank
     ),
     testing_before AS (
       SELECT tank, SUM(qty) AS qty FROM fuel_testing WHERE shift_date < $1 GROUP BY tank
     ),
     testing_period AS (
       SELECT tank, SUM(qty) AS qty FROM fuel_testing WHERE shift_date BETWEEN $1 AND $2 GROUP BY tank
     )
     SELECT
       tm.tank,
       tm.fuel,
       tm.active,
       tm.capacity,
       tm.base_stock
         + COALESCE(rb.qty, 0)
         - COALESCE(sb.qty, 0)
         - COALESCE(tb.qty, 0) AS opening_stock,
       COALESCE(rp.qty, 0) AS received,
       COALESCE(sp.qty, 0) AS sales,
       COALESCE(tp.qty, 0) AS testing,
       tm.base_stock
         + COALESCE(rb.qty, 0)
         - COALESCE(sb.qty, 0)
         - COALESCE(tb.qty, 0)
         + COALESCE(rp.qty, 0)
         - COALESCE(sp.qty, 0)
         - COALESCE(tp.qty, 0) AS closing_stock,
       latest_dip.liters AS dip_liters,
       latest_dip.shift_date AS dip_date,
       CASE WHEN latest_dip.liters IS NULL THEN NULL ELSE
         tm.base_stock
           + COALESCE(rb.qty, 0)
           - COALESCE(sb.qty, 0)
           - COALESCE(tb.qty, 0)
           + COALESCE(rp.qty, 0)
           - COALESCE(sp.qty, 0)
           - COALESCE(tp.qty, 0)
           - latest_dip.liters
       END AS closing_dip_gap
     FROM tank_master tm
     LEFT JOIN receipts_before rb ON rb.tank = tm.tank
     LEFT JOIN receipts_period rp ON rp.tank = tm.tank
     LEFT JOIN sales_before sb ON sb.tank = tm.tank
     LEFT JOIN sales_period sp ON sp.tank = tm.tank
     LEFT JOIN testing_before tb ON tb.tank = tm.tank
     LEFT JOIN testing_period tp ON tp.tank = tm.tank
     LEFT JOIN LATERAL (
       SELECT liters, shift_date
       FROM dip_records
       WHERE tank = tm.tank AND shift_date <= $2
       ORDER BY shift_date DESC, timestamp DESC
       LIMIT 1
     ) latest_dip ON TRUE
     ORDER BY tm.tank`,
    [from, to],
  );
  return result.rows;
}

export async function getSalesTotals(from: string, to: string): Promise<NumericRow> {
  const result = await pool.query<NumericRow>(
    `SELECT
       COALESCE((
         SELECT SUM(nr.sale_qty)
         FROM nozzle_readings nr
         WHERE nr.shift_date BETWEEN $1 AND $2
       ), 0) AS fuel_liters,
       COALESCE((
         SELECT SUM(nr.sale_qty * COALESCE(nr.unit_rate, 0))
         FROM nozzle_readings nr
         WHERE nr.shift_date BETWEEN $1 AND $2
       ), 0) AS fuel_amount,
       COALESCE((
         SELECT SUM(nr.sale_qty)
         FROM nozzle_readings nr
         WHERE nr.shift_date BETWEEN $1 AND $2 AND nr.unit_rate IS NULL
       ), 0) AS unpriced_fuel_liters,
       COALESCE((
         SELECT SUM(amount)
         FROM sales_entries
         WHERE shift_date BETWEEN $1 AND $2
       ), 0) AS product_amount`,
    [from, to],
  );
  return result.rows[0];
}

export async function getContractorCreditTotals(from: string, to: string): Promise<NumericRow[]> {
  const result = await pool.query<NumericRow>(
    `SELECT
       contractor_id,
       MAX(contractor_name) AS contractor_name,
       COALESCE(SUM(CASE WHEN shift_date < $1 AND entry_type = 'credit' THEN amount
                         WHEN shift_date < $1 AND entry_type = 'debit' THEN -amount
                         ELSE 0 END), 0) AS opening_balance,
       COALESCE(SUM(CASE WHEN shift_date BETWEEN $1 AND $2 AND entry_type = 'credit' THEN amount ELSE 0 END), 0) AS credit_issued,
       COALESCE(SUM(CASE WHEN shift_date BETWEEN $1 AND $2 AND entry_type = 'debit' THEN amount ELSE 0 END), 0) AS payments_received,
       COALESCE(SUM(CASE WHEN shift_date <= $2 AND entry_type = 'credit' THEN amount
                         WHEN shift_date <= $2 AND entry_type = 'debit' THEN -amount
                         ELSE 0 END), 0) AS closing_balance
     FROM contractor_ledger
     GROUP BY contractor_id
     ORDER BY MAX(contractor_name)`,
    [from, to],
  );
  return result.rows;
}

export async function getContractorCreditBreakdown(from: string, to: string): Promise<{ fuel: number; lube: number; cash: number }> {
  const result = await pool.query<NumericRow>(
    `SELECT
       COALESCE(SUM(CASE WHEN category = 'fuel' THEN amount ELSE 0 END), 0) AS fuel_amount,
       COALESCE(SUM(CASE WHEN category = 'lube' THEN amount ELSE 0 END), 0) AS lube_amount,
       COALESCE(SUM(CASE WHEN category = 'cash' THEN amount ELSE 0 END), 0) AS cash_amount
     FROM contractor_ledger
     WHERE shift_date BETWEEN $1 AND $2 AND entry_type = 'credit'`,
    [from, to],
  );
  const row = result.rows[0];
  return {
    fuel: toNumber(row?.fuel_amount),
    lube: toNumber(row?.lube_amount),
    cash: toNumber(row?.cash_amount),
  };
}

export async function getPaymentsByMode(from: string, to: string): Promise<Record<string, number>> {
  const result = await pool.query<NumericRow>(
    `SELECT
       payment_mode,
       SUM(amount) AS total_amount
     FROM payments
     WHERE shift_date BETWEEN $1 AND $2
     GROUP BY payment_mode`,
    [from, to],
  );
  const breakdown: Record<string, number> = {
    cash: 0,
    upi: 0,
    fleet_card: 0,
    bank_card: 0,
    bank_transfer: 0,
    others: 0,
  };
  for (const row of result.rows) {
    const mode = String(row.payment_mode || 'others').toLowerCase().replace(/[^a-z_]/g, '_');
    if (mode in breakdown) {
      breakdown[mode] = toNumber(row.total_amount);
    } else {
      breakdown.others += toNumber(row.total_amount);
    }
  }
  return breakdown;
}

function toNumber(value: string | number | boolean | null): number {
  return value === null ? 0 : Number(value);
}
