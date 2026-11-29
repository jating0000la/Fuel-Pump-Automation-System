import { pool } from '../config';
import type { PaymentEntry, PaymentCollectorEntry } from '@pump/shared';

export async function getMachines(): Promise<string[]> {
  const result = await pool.query("SELECT DISTINCT 'Machine ' || BTRIM(machine_no) AS machine_name FROM master_tanks WHERE active = TRUE AND NULLIF(BTRIM(machine_no), '') IS NOT NULL ORDER BY machine_name");
  return result.rows.map((r) => r.machine_name);
}

export async function insertPayments(entries: PaymentCollectorEntry[]): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const e of entries) {
      await client.query(
        `INSERT INTO payments (shift_date, shift_name, machine, payment_mode, amount, reference, entered_by, fuel_amounts)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [e.shift_date,e.shift_name,e.machine,e.mode,e.amount,e.reference,e.entered_by,JSON.stringify(e.fuel_amounts ?? {})]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function getRecentPayments(): Promise<PaymentEntry[]> {
  const result = await pool.query<PaymentEntry>(
    'SELECT * FROM payments ORDER BY timestamp DESC, id DESC',
  );
  return result.rows;
}
