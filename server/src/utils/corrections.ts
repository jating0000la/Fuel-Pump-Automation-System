import { correctionContext, recordAudit } from './audit';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config';
import { sendSuccess, sendError } from './response';
const text = z.string().trim().min(1);
const positive = z.number().finite().positive();
const mode = z.enum(['cash','upi','fleet_card','bank_card','bank_transfer','others']);
const vehicle = text.transform(v => v.replace(/[\s-]/g, '').toUpperCase()).refine(v => /^(?:[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/.test(v), 'Enter a valid vehicle number');
const definitions = {
  expenses: { table: 'expenses', schema: z.object({ category: text, description: text, amount: positive, payment_mode: mode }) },
  payments: { table: 'payments', schema: z.object({ amount: positive, payment_mode: mode, entered_by: text, fuel_amounts: z.record(z.string(), z.number().finite().nonnegative()).optional() }) },
  rates: { table: 'fuel_rates', schema: z.object({ rate: positive }) },
  contractors: { table: 'contractor_master', schema: z.object({ name: text, contact: text.max(15), address: z.string(), fuel_discounts: z.record(z.string(), z.number().finite().nonnegative()) }) },
  vehicles: { table: 'contractor_vehicles', schema: z.object({ vehicle_number: vehicle, driver_name: text, driver_contact: z.string().max(15) }) },
  'contractor-payments': { table: 'contractor_payments', schema: z.object({ amount: positive, payment_mode: mode, reference: z.string().nullable() }) },
  ledger: { table: 'contractor_ledger', schema: z.object({ amount: positive.optional(), quantity: positive.nullable().optional(), payment_mode: mode.nullable().optional(), reference: z.string().nullable(), description: z.string().nullable() }) },
} as const;

export function correctRecord(kind: keyof typeof definitions) {
  return async (req: Request, res: Response): Promise<void> => {
    const definition = definitions[kind];
    const parsed = definition.schema.safeParse(req.body);
    if (!parsed.success) { sendError(res, parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')); return; }
    const id = kind === 'contractors' ? req.params.id : Number(req.params.id);
    if (!id || (typeof id === 'number' && (!Number.isInteger(id) || id <= 0))) { sendError(res, 'Valid record ID required'); return; }
    const client = await pool.connect();
    try {
      const context = correctionContext(req);
      await client.query('BEGIN');
      const old = (await client.query(`SELECT * FROM ${definition.table} WHERE id=$1 FOR UPDATE`, [id])).rows[0];
      if (!old) throw new Error('Record not found');
      const data: Record<string, unknown> = parsed.data;
      if (kind === 'ledger') {
        if (old.payment_id) throw new Error('Correct this entry through its payment');
        if (old.category === 'fuel' && old.entry_type === 'credit') {
          const quantity = Number(data.quantity);
          if (!Number.isFinite(quantity) || quantity <= 0 || !old.quantity || !old.rate) throw new Error('Positive fuel quantity required');
          data.amount = Math.round(quantity * Number(old.rate) * 100) / 100;
          data.discount_amount = Math.round(Number(old.discount_per_litre ?? Number(old.discount_amount) / Number(old.quantity)) * quantity * 100) / 100;
        } else if (!Number.isFinite(data.amount)) throw new Error('Positive amount required');
      }
      if (kind === 'payments' && Object.keys(old.fuel_amounts ?? {}).length) {
        const amounts = data.fuel_amounts as Record<string, number> | undefined;
        if (!amounts || Object.keys(amounts).sort().join() !== Object.keys(old.fuel_amounts).sort().join()) throw new Error('Keep the recorded fuel breakdown');
        data.amount = Math.round(Object.values(amounts).reduce((sum, amount) => sum + amount, 0) * 100) / 100;
        if (Number(data.amount) <= 0) throw new Error('Positive collection amount required');
      }
      const fields = Object.keys(data);
      const values = Object.values(data).map(value => value && typeof value === 'object' ? JSON.stringify(value) : value);
      await client.query(`UPDATE ${definition.table} SET ${fields.map((field, index) => `${field}=$${index+1}`).join(',')} WHERE id=$${fields.length+1}`, [...values,id]);
      if (kind === 'contractors') {
        for (const table of ['contractor_vehicles','contractor_payments','contractor_ledger','contractor_driver_credit']) {
          const linked=(await client.query(`SELECT * FROM ${table} WHERE contractor_id=$1 FOR UPDATE`,[id])).rows;
          await client.query(`UPDATE ${table} SET contractor_name=$1 WHERE contractor_id=$2`, [data.name,id]);
          for(const row of linked) await recordAudit(client,table,row.id,row,{...row,contractor_name:data.name},context);
        }
      }
      if (kind === 'contractor-payments') {
        const p = parsed.data as { amount: number; payment_mode: string; reference: string | null };
        const linked = (await client.query('SELECT * FROM contractor_ledger WHERE payment_id=$1 FOR UPDATE',[id])).rows;
        await client.query('UPDATE contractor_ledger SET amount=$1,payment_mode=$2,reference=$3 WHERE payment_id=$4', [p.amount,p.payment_mode,p.reference,id]);
        for (const row of linked) await recordAudit(client,'contractor_ledger',row.id,row,{...row,amount:p.amount,payment_mode:p.payment_mode,reference:p.reference},context);
      }
      const updated = (await client.query(`SELECT * FROM ${definition.table} WHERE id=$1`, [id])).rows[0];
      await recordAudit(client,definition.table,id,old,updated,context);
      await client.query('COMMIT');
      sendSuccess(res, { saved: true });
    } catch (error) { await client.query('ROLLBACK'); sendError(res, (error as Error).message); }
    finally { client.release(); }
  };
}
