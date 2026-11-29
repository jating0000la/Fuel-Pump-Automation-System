import type { PoolClient } from 'pg';
import { pool } from '../config';
import type { Contractor, ContractorVehicle, ContractorPayment, ContractorDriverCredit, ContractorLedgerEntry, ContractorLedgerSummary } from '@pump/shared';

export async function getContractorCount(): Promise<number> {
  const result = await pool.query('SELECT COUNT(*)::int as count FROM contractor_master');
  return result.rows[0].count;
}

export async function getActiveFuelNames(client?: PoolClient): Promise<string[]> {
  const result = await (client ?? pool).query<{ name: string }>(
    'SELECT DISTINCT fuel AS name FROM master_tanks WHERE active = TRUE ORDER BY name',
  );
  return result.rows.map((row) => row.name);
}

export async function getContractors(): Promise<Contractor[]> {
  const result = await pool.query<Contractor>('SELECT * FROM contractor_master ORDER BY created_at DESC');
  return result.rows.map(normalizeContractor);
}

export async function getContractorById(id: string, client?: PoolClient): Promise<Contractor | null> {
  const result = await (client ?? pool).query<Contractor>('SELECT * FROM contractor_master WHERE id = $1' + (client ? ' FOR SHARE' : ''), [id]);
  return result.rows[0] ? normalizeContractor(result.rows[0]) : null;
}

export async function insertContractor(c: Omit<Contractor, 'created_at'>): Promise<Contractor> {
  const result = await pool.query<Contractor>(
    `INSERT INTO contractor_master (id, name, contact, email, company, address, gst, offer_per_litre, fuel_discounts)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) RETURNING *`,
    [c.id, c.name, c.contact, c.email, c.company, c.address, c.gst, c.offer_per_litre, JSON.stringify(c.fuel_discounts)],
  );
  return normalizeContractor(result.rows[0]);
}

function normalizeContractor(row: Contractor): Contractor {
  const discounts = row.fuel_discounts;
  return {
    ...row,
    fuel_discounts: typeof discounts === 'string' ? JSON.parse(discounts) as Record<string, number> : discounts ?? {},
  };
}

export async function getVehicles(): Promise<ContractorVehicle[]> {
  const result = await pool.query<ContractorVehicle>('SELECT * FROM contractor_vehicles ORDER BY created_at DESC');
  return result.rows;
}

export async function insertVehicle(v: Omit<ContractorVehicle, 'id' | 'created_at'>): Promise<ContractorVehicle> {
  const result = await pool.query<ContractorVehicle>(
    `INSERT INTO contractor_vehicles (contractor_id, contractor_name, vehicle_number, driver_name, driver_contact)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [v.contractor_id, v.contractor_name, v.vehicle_number, v.driver_name, v.driver_contact],
  );
  return result.rows[0];
}

export async function insertPayment(p: Omit<ContractorPayment, 'id' | 'created_at'>): Promise<ContractorPayment> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<ContractorPayment>(
      `INSERT INTO contractor_payments (contractor_id, contractor_name, shift_date, shift_name, amount, payment_mode, reference, user_email)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [p.contractor_id,p.contractor_name,p.shift_date,p.shift_name,p.amount,p.payment_mode,p.reference,p.user_email]);
    await client.query(`INSERT INTO contractor_ledger
      (contractor_id, contractor_name, shift_date, shift_name, entry_type, category, amount, reference, payment_mode, payment_id)
      VALUES ($1,$2,$3,$4,'debit','cash',$5,$6,$7,$8)`,
      [p.contractor_id,p.contractor_name,p.shift_date,p.shift_name,p.amount,p.reference,p.payment_mode,result.rows[0].id]);
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function insertDriverCredit(c: Omit<ContractorDriverCredit, 'id' | 'created_at'>, client?: PoolClient): Promise<ContractorDriverCredit> {
  const result = await (client ?? pool).query<ContractorDriverCredit>(
    `INSERT INTO contractor_driver_credit
     (contractor_id, contractor_name, vehicle_number, driver_name, driver_contact, shift_date, shift_name,
      credit_type, cash_amount, cash_remark, fuel_name, fuel_qty, fuel_rate, fuel_amount,
      offer_per_litre, discount_amount, final_credit_amount, user_email)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
    [
      c.contractor_id, c.contractor_name, c.vehicle_number, c.driver_name, c.driver_contact, c.shift_date,
      c.shift_name,
      c.credit_type, c.cash_amount, c.cash_remark, c.fuel_name, c.fuel_qty, c.fuel_rate, c.fuel_amount,
      c.offer_per_litre, c.discount_amount, c.final_credit_amount, c.user_email,
    ],
  );
  return result.rows[0];
}

export async function insertLedgerEntry(entry: Omit<ContractorLedgerEntry, 'id' | 'created_at'>, client?:PoolClient): Promise<ContractorLedgerEntry> {
  const result = await (client ?? pool).query<ContractorLedgerEntry>(
    `INSERT INTO contractor_ledger
     (contractor_id, contractor_name, shift_date, shift_name, entry_type, vehicle_number, driver_name, driver_contact, category, item_name, quantity, rate, amount, reference, description, discount_amount, payment_mode, gross_rate, discount_per_litre)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
    [
      entry.contractor_id,
      entry.contractor_name,
      entry.shift_date,
      entry.shift_name,
      entry.entry_type,
      entry.vehicle_number,
      entry.driver_name,
      entry.driver_contact,
      entry.category,
      entry.item_name,
      entry.quantity,
      entry.rate,
      entry.amount,
      entry.reference,
      entry.description,
      entry.discount_amount ?? 0,
      entry.payment_mode,
      entry.gross_rate ?? null,
      entry.discount_per_litre ?? null,
    ],
  );
  return result.rows[0];
}

export async function getLedger(contractorId?: string): Promise<ContractorLedgerEntry[]> {
  const result = await pool.query<ContractorLedgerEntry>(`
    SELECT *, SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END)
      OVER (PARTITION BY contractor_id ORDER BY shift_date, created_at, id ROWS UNBOUNDED PRECEDING) AS balance
    FROM contractor_ledger WHERE ($1::text IS NULL OR contractor_id = $1)
    ORDER BY shift_date DESC, created_at DESC, id DESC`, [contractorId ?? null]);
  return result.rows;
}

export async function getPayments(): Promise<ContractorPayment[]> {
  return (await pool.query<ContractorPayment>('SELECT * FROM contractor_payments ORDER BY created_at DESC, id DESC')).rows;
}

export async function getLedgerSummaries(): Promise<ContractorLedgerSummary[]> {
  const result = await pool.query<ContractorLedgerSummary>(
    `SELECT contractor_id, contractor_name,
      COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE 0 END), 0)::numeric AS credit,
      COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE 0 END), 0)::numeric AS debit,
      COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END), 0)::numeric AS balance
     FROM contractor_ledger
     GROUP BY contractor_id, contractor_name
     ORDER BY contractor_name`,
  );
  return result.rows.map((row) => ({
    ...row,
    credit: Number(row.credit),
    debit: Number(row.debit),
    balance: Number(row.balance),
  }));
}
