import { randomUUID } from 'node:crypto';
import { getNozzleBatchContext, saveNozzleBatch } from './nozzleBatchService';
import { pool } from '../config';
import { recordAudit, type AuditContext } from '../utils/audit';
import * as ioclModel from '../models/ioclModel';
import type { IoclResponse, FuelInInput, NozzleReadingInput, DipInput, FuelTestingInput } from '@pump/shared';
import { getCurrentShiftContext } from '../utils/date';

function validateShiftDate(value: string): string {
  if (
    typeof value !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new Error('A valid shift date is required');
  }
  return value;
}

function getEntryShiftName(shiftDate: string): 'Day' | 'Night' {
  const current = getCurrentShiftContext();
  return shiftDate === current.shiftDate ? current.shiftName : 'Day';
}

export async function getIoclData(): Promise<IoclResponse> {
  const [tanks, fuelIn, nozzleReadings, dipRecords, fuelTesting] = await Promise.all([
    ioclModel.getMasterTanks(),
    ioclModel.getRecentFuelIn(),
    ioclModel.getRecentNozzleReadings(),
    ioclModel.getRecentDipRecords(),
    ioclModel.getRecentFuelTesting(),
  ]);
  return { tanks, fuelIn, nozzleReadings, dipRecords, fuelTesting };
}

export async function addFuelIn(input: FuelInInput): Promise<void> {
  if (!input.tank || !input.fuel || !Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error('Date, tank, fuel, and positive quantity are required');
  }

  const tank = await ioclModel.getTankByName(input.tank);
  if (!tank) {
    throw new Error(`Tank not found: ${input.tank}`);
  }

  if (input.purpose === 'Testing') {
    const nozzle = await ioclModel.getTankByNozzle(input.nozzle ?? '');
    if (!nozzle || nozzle.tank !== tank.tank) throw new Error('Choose a nozzle mapped to this tank');
    await recordFuelTesting({ shift_date: input.shift_date, nozzle: nozzle.nozzle, qty: input.qty, purpose: 'Testing' });
    return;
  }
  if (input.purpose !== 'Purchase') throw new Error('Purpose must be Purchase or Testing');
  if (input.nozzle) {
    const nozzle = await ioclModel.getTankByNozzle(input.nozzle);
    if (!nozzle || nozzle.tank !== tank.tank) throw new Error('Nozzle does not belong to this tank');
  }
  input = { ...input, fuel: tank.fuel };
  if (input.qty > tank.capacity) {
    throw new Error(`Quantity ${input.qty} exceeds tank capacity ${tank.capacity}`);
  }

  const shiftDate = validateShiftDate(input.shift_date);
  await ioclModel.insertFuelIn({ ...input, shift_date: shiftDate, shift_name: getEntryShiftName(shiftDate) });
}

export async function recordFuelTesting(input: FuelTestingInput): Promise<void> {
  if (!input.nozzle || !Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error('Date, nozzle, and a positive testing quantity are required');
  }
  const tank = await ioclModel.getTankByNozzle(input.nozzle);
  if (!tank) throw new Error(`No tank found for nozzle: ${input.nozzle}`);
  const shiftDate = validateShiftDate(input.shift_date);
  await ioclModel.insertFuelTesting({ ...input, shift_date: shiftDate, shift_name: getEntryShiftName(shiftDate) }, tank);
}

export async function recordNozzleReading(input: NozzleReadingInput, user: {id:number;name:string}): Promise<void> {
  if (!input.nozzle || !Number.isFinite(input.current_reading) || input.current_reading < 0) {
    throw new Error('Date, nozzle, and non-negative current reading are required');
  }

  const date=validateShiftDate(input.shift_date);
  const shift=input.shift_name ?? getEntryShiftName(date);
  const context=await getNozzleBatchContext(date,shift);
  const row=context.rows.find(row=>row.nozzle===input.nozzle);
  if(!row)throw new Error(`No active Tank Master mapping for ${input.nozzle}`);
  await saveNozzleBatch({requestId:randomUUID(),date,shift,entries:[{nozzle:input.nozzle,current:input.current_reading,expectedPrevious:row.previous}]},user);
}

export async function recordDip(input: DipInput): Promise<number> {
  if (!input.tank || !Number.isFinite(input.dip) || input.dip <= 0) {
    throw new Error('Date, tank, and positive dip value are required');
  }

  const tank = await ioclModel.getTankByName(input.tank);
  if (!tank) {
    throw new Error(`Tank not found: ${input.tank}`);
  }
  if (tank.radius <= 0 || tank.length <= 0) {
    throw new Error(`Tank dimensions are required to calculate dip stock for ${input.tank}.`);
  }

  const liters = calculateDipLiters(tank.radius, tank.length, input.dip / 10);
  const shiftDate = validateShiftDate(input.shift_date);
  await ioclModel.insertDipRecord({ ...input, fuel: tank.fuel, shift_date: shiftDate, shift_name: getEntryShiftName(shiftDate) }, liters);
  return liters;
}

/**
 * Trigonometric formula for horizontal cylindrical tank volume:
 * V = L × [r² × arccos((r−d)/r) − (r−d) × √(2rd − d²)] / 1000
 *
 * where r = radius (cm), d = dip (cm), L = length (cm).
 * Result is in litres.
 */
export function calculateDipLiters(radius: number, length: number, dip: number): number {
  const r = radius;
  const d = Math.min(dip, 2 * r); // dip can't exceed diameter
  const segment = (r - d);

  // arccos((r−d)/r)
  const acosArg = Math.max(-1, Math.min(1, segment / r));
  const arccosVal = Math.acos(acosArg);

  // √(2rd − d²)
  const sqrtTerm = Math.sqrt(Math.max(0, 2 * r * d - d * d));

  // Volume in cm³ → convert to litres (1000 cm³ = 1 litre)
  const volumeCm3 = length * (r * r * arccosVal - segment * sqrtTerm);
  const liters = volumeCm3 / 1000;

  return Math.round(liters * 100) / 100; // round to 2 decimals
}

/**
 * Void (delete) a wrong entry. For nozzle readings the downstream readings of
 * the same nozzle are recomputed so sale quantities stay consistent.
 */
export async function voidEntry(kind: string, id: number, context:AuditContext): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('A valid entry id is required');
  }
  const table = ioclModel.resolveVoidTable(kind);
  if (!table) {
    throw new Error(`Unknown entry type: ${kind}`);
  }

  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    if(table==='nozzle_readings') await client.query('LOCK TABLE nozzle_readings IN SHARE ROW EXCLUSIVE MODE');
    const row=(await client.query(`SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`,[id])).rows[0];
    if(!row) throw new Error('Entry not found');
    await client.query(`DELETE FROM ${table} WHERE id=$1`,[id]);
    await recordAudit(client,table,id,row,null,context);
    if(table==='nozzle_readings') {
      const chain=(await client.query(`SELECT * FROM nozzle_readings WHERE nozzle=$1 ORDER BY shift_date,CASE COALESCE(shift_name,'Day') WHEN 'Day' THEN 0 ELSE 1 END,timestamp,id`,[row.nozzle])).rows;
      let previous=0;
      for(const reading of chain) {
        const after={...reading,previous_reading:previous,sale_qty:reading.current_reading-previous};
        if(after.sale_qty < 0) throw new Error('Removal would cause a negative sale');
        await client.query('UPDATE nozzle_readings SET previous_reading=$1,sale_qty=$2 WHERE id=$3',[previous,after.sale_qty,reading.id]);
        await recordAudit(client,table,reading.id,reading,after,context);
        previous=reading.current_reading;
      }
    }
    await client.query('COMMIT');
  } catch(error) {await client.query('ROLLBACK');throw error;}
  finally {client.release();}
}
