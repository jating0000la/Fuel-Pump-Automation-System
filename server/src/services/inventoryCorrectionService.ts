import { recordAudit, type AuditContext } from '../utils/audit';
import { z } from 'zod';
import { pool } from '../config';
import { calculateDipLiters } from './ioclService';
const definitions = {
  'fuel-in': { table:'fuel_in', schema:z.object({ qty:z.number().finite().positive(), invoice_no:z.string().nullable() }) },
  testing: { table:'fuel_testing', schema:z.object({ qty:z.number().finite().positive() }) },
  dip: { table:'dip_records', schema:z.object({ dip:z.number().finite().positive() }) },
  nozzle: { table:'nozzle_readings', schema:z.object({ current_reading:z.number().finite().nonnegative(), unit_rate:z.number().finite().positive().multipleOf(0.01).optional() }) },
} as const;
export async function correctInventory(kind: string, id: number, input: unknown, context:AuditContext): Promise<void> {
  const definition = definitions[kind as keyof typeof definitions];
  if (!definition || !Number.isInteger(id) || id <= 0) throw new Error('Valid record type and ID required');
  const parsed = definition.schema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues.map(i => i.message).join('; '));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize changes to a nozzle chain, including concurrent corrections.
    if (kind === 'nozzle') await client.query('LOCK TABLE nozzle_readings IN SHARE ROW EXCLUSIVE MODE');
    const old = (await client.query(`SELECT * FROM ${definition.table} WHERE id=$1 FOR UPDATE`,[id])).rows[0];
    if (!old) throw new Error('Inventory record not found');
    const data: Record<string, unknown> = parsed.data;
    if (kind === 'nozzle' && data.unit_rate !== undefined && Number(data.unit_rate) !== Number(old.unit_rate)) {
      data.fuel_rate_id = null;
      data.pricing_captured_at = new Date().toISOString();
    }
    const tank = (await client.query('SELECT * FROM master_tanks WHERE tank=$1 ORDER BY id LIMIT 1',[old.tank])).rows[0];
    if (!tank) throw new Error('Tank not found');
    if (kind === 'fuel-in' && Number(data.qty) > tank.capacity) throw new Error('Quantity exceeds tank capacity');
    if (kind === 'dip') {
      if (tank.radius <= 0 || tank.length <= 0) throw new Error('Tank dimensions are required');
      const dipCm = Number(data.dip) / 10;
      if (dipCm > 2 * Number(tank.radius)) throw new Error('Dip value cannot exceed the tank diameter.');
      data.liters = calculateDipLiters(Number(tank.radius),Number(tank.length),dipCm);
    }
    const fields=Object.keys(data);
    await client.query(`UPDATE ${definition.table} SET ${fields.map((field,index) => `${field}=$${index+1}`).join(',')} WHERE id=$${fields.length+1}`,[...Object.values(data),id]);
    if (kind === 'nozzle') {
      const chain = (await client.query(`SELECT * FROM nozzle_readings WHERE nozzle=$1 ORDER BY shift_date,CASE COALESCE(shift_name,'Day') WHEN 'Day' THEN 0 ELSE 1 END,timestamp,id`,[old.nozzle])).rows;
      let previous=0;
      for (const row of chain) {
        if (row.current_reading < previous) throw new Error('Reading would make a later sale negative. Check previous and next readings.');
        await client.query('UPDATE nozzle_readings SET previous_reading=$1,sale_qty=$2 WHERE id=$3',[previous,row.current_reading-previous,row.id]);
        const after={...row,previous_reading:previous,sale_qty:row.current_reading-previous};
        if(row.id !== id) await recordAudit(client,'nozzle_readings',row.id,row,after,context);
        previous=row.current_reading;
      }
    }
    const after=(await client.query(`SELECT * FROM ${definition.table} WHERE id=$1`,[id])).rows[0];
    await recordAudit(client,definition.table,id,old,after,context);
    await client.query('COMMIT');
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
