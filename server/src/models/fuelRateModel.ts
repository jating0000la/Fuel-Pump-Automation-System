import { pool } from '../config';
import type { FuelRateRecord } from '@pump/shared';

export async function insertFuelRates(date: string, entries: { fuelName: string; rate: number }[]): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE fuel_rates IN SHARE ROW EXCLUSIVE MODE');
    let saved = 0;
    for (const entry of entries) {
      const previous = (await client.query('SELECT rate FROM fuel_rates WHERE fuel_name=$1 AND date<=$2 AND effective_at<=NOW() ORDER BY date DESC,effective_at DESC,id DESC LIMIT 1', [entry.fuelName,date])).rows[0];
      if (previous && Number(previous.rate) === entry.rate) continue;
      await client.query('INSERT INTO fuel_rates(date,fuel_name,rate) VALUES ($1,$2,$3)', [date,entry.fuelName,entry.rate]);
      saved++;
    }
    await client.query('COMMIT');
    return saved;
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function getRecentRates(): Promise<FuelRateRecord[]> {
  const result = await pool.query<FuelRateRecord>(
    'SELECT * FROM fuel_rates ORDER BY date DESC, created_at DESC, id DESC',
  );
  return result.rows;
}

export async function getActiveFuelNames(): Promise<string[]> {
  const result = await pool.query<{ name: string }>(
    'SELECT DISTINCT fuel AS name FROM master_tanks WHERE active = TRUE ORDER BY name',
  );
  return result.rows.map((row) => row.name);
}

export async function getRateForFuelOnDate(fuelName: string, date: string): Promise<FuelRateRecord | null> {
  const result = await pool.query<FuelRateRecord>(
    `SELECT * FROM fuel_rates
     WHERE fuel_name = $1 AND date <= $2 AND effective_at <= NOW()
     ORDER BY date DESC, effective_at DESC, id DESC LIMIT 1`,
    [fuelName, date],
  );
  return result.rows[0] ?? null;
}
