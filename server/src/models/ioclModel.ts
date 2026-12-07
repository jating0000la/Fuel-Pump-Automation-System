import { pool } from '../config';
import type { MasterTank, FuelInRecord, FuelInInput, NozzleReading, DipRecord, DipInput, FuelTestingRecord, FuelTestingInput } from '@pump/shared';

export async function getMasterTanks(): Promise<MasterTank[]> {
  const result = await pool.query<MasterTank>('SELECT * FROM tank_nozzle_master WHERE active = TRUE ORDER BY tank, nozzle');
  return result.rows.map((row) => ({
    ...row,
    capacity: Number(row.capacity),
    diameter: Number(row.diameter),
    length: Number(row.length),
    radius: Number(row.radius),
    opening_stock: Number(row.opening_stock),
  }));
}

export async function getTankByNozzle(nozzle: string): Promise<MasterTank | null> {
  const result = await pool.query<MasterTank>('SELECT * FROM tank_nozzle_master WHERE nozzle = $1 AND active = TRUE', [nozzle]);
  return result.rows[0] ?? null;
}

export async function getTankByName(tankName: string): Promise<MasterTank | null> {
  const result = await pool.query<MasterTank>(
    'SELECT * FROM tank_nozzle_master WHERE tank = $1 AND active = TRUE ORDER BY id LIMIT 1',
    [tankName],
  );
  return result.rows[0] ?? null;
}

export async function insertFuelTesting(input: FuelTestingInput, tank: MasterTank): Promise<FuelTestingRecord> {
  const result = await pool.query<FuelTestingRecord>(
    `INSERT INTO fuel_testing (shift_date, shift_name, tank, fuel, nozzle, qty, purpose)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [input.shift_date, input.shift_name, tank.tank, tank.fuel, input.nozzle, input.qty, input.purpose ?? null],
  );
  return result.rows[0];
}

export async function getRecentFuelTesting(): Promise<FuelTestingRecord[]> {
  const result = await pool.query<FuelTestingRecord>(
    'SELECT * FROM fuel_testing ORDER BY timestamp DESC, id DESC',
  );
  return result.rows.map((row) => ({ ...row, qty: Number(row.qty) }));
}

export async function insertFuelIn(input: FuelInInput): Promise<FuelInRecord> {
  const result = await pool.query<FuelInRecord>(
    `INSERT INTO fuel_in (shift_date, shift_name, tank, fuel, qty, purpose, invoice_no, nozzle)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [input.shift_date, input.shift_name, input.tank, input.fuel, input.qty, input.purpose, input.invoice_no, input.nozzle],
  );
  return result.rows[0];
}

export async function getRecentFuelIn(): Promise<FuelInRecord[]> {
  const result = await pool.query<FuelInRecord>(
    'SELECT * FROM fuel_in ORDER BY timestamp DESC, id DESC',
  );
  return result.rows;
}

export async function getPreviousReading(nozzle: string, shiftDate: string): Promise<number> {
  const result = await pool.query(
    `SELECT current_reading FROM nozzle_readings
     WHERE nozzle = $1 AND shift_date <= $2
     ORDER BY shift_date DESC, timestamp DESC LIMIT 1`,
    [nozzle, shiftDate],
  );
  return result.rows[0]?.current_reading ?? 0;
}

export async function getRecentNozzleReadings(): Promise<NozzleReading[]> {
  const result = await pool.query<NozzleReading>(
    'SELECT * FROM nozzle_readings ORDER BY timestamp DESC, id DESC',
  );
  return result.rows.map((row) => ({
    ...row,
    current_reading: Number(row.current_reading),
    previous_reading: Number(row.previous_reading),
    sale_qty: Number(row.sale_qty),
  }));
}

export async function insertDipRecord(input: DipInput, liters: number): Promise<DipRecord> {
  const result = await pool.query<DipRecord>(
    `INSERT INTO dip_records (shift_date, shift_name, tank, fuel, dip, liters)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [input.shift_date, input.shift_name, input.tank, input.fuel, input.dip, liters],
  );
  return result.rows[0];
}

export async function getRecentDipRecords(): Promise<DipRecord[]> {
  const result = await pool.query<DipRecord>(
    'SELECT * FROM dip_records ORDER BY timestamp DESC, id DESC',
  );
  return result.rows.map((row) => ({
    ...row,
    dip: Number(row.dip),
    liters: Number(row.liters),
  }));
}

type VoidTable = 'fuel_in' | 'nozzle_readings' | 'fuel_testing' | 'dip_records';

const VOID_TABLES: Record<string, VoidTable> = {
  'fuel-in': 'fuel_in',
  'nozzle': 'nozzle_readings',
  'testing': 'fuel_testing',
  'dip': 'dip_records',
};

export function resolveVoidTable(kind: string): VoidTable | null {
  return VOID_TABLES[kind] ?? null;
}

export async function getNozzleReadingById(id: number): Promise<NozzleReading | null> {
  const result = await pool.query<NozzleReading>(
    'SELECT * FROM nozzle_readings WHERE id = $1',
    [id],
  );
  return result.rows[0] ?? null;
}

export async function deleteById(table: VoidTable, id: number): Promise<boolean> {
  const result = await pool.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Recompute previous_reading and sale_qty for every reading of a nozzle in
 * chronological order. Used after a reading is edited or voided so downstream
 * sale quantities stay consistent.
 */
export async function recomputeNozzleChain(nozzle: string): Promise<void> {
  const result = await pool.query<NozzleReading>(
    `SELECT * FROM nozzle_readings WHERE nozzle = $1 ORDER BY shift_date ASC,CASE COALESCE(shift_name,'Day') WHEN 'Day' THEN 0 ELSE 1 END,timestamp ASC,id ASC`,
    [nozzle],
  );
  let previous = 0;
  for (const row of result.rows) {
    const current = Number(row.current_reading);
    const sale = current - previous;
    if (Number(row.previous_reading) !== previous || Number(row.sale_qty) !== sale) {
      await pool.query(
        'UPDATE nozzle_readings SET previous_reading = $1, sale_qty = $2 WHERE id = $3',
        [previous, sale, row.id],
      );
    }
    previous = current;
  }
}
