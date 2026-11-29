import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../config';
import type { AuthUser, ShiftReconciliation, ShiftClosure } from '@pump/shared';
import { recordAudit } from '../utils/audit';
const round=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
export function validateShift(date:unknown,shift:unknown):asserts date is string {
  if(typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) throw new Error('Valid operational date required');
  if(shift!=='Day' && shift!=='Night') throw new Error('Choose Day or Night shift');
}
async function calculate(client:PoolClient,date:string,shift:'Day'|'Night'):Promise<ShiftReconciliation> {
  const sources:Record<string,Record<string,any>[]>={};
  for(const table of ['nozzle_readings','payments','sales_entries','contractor_ledger','expenses']) {
    sources[table]=(await client.query(`SELECT * FROM ${table} WHERE shift_date=$1 AND COALESCE(shift_name,'Day')=$2 ORDER BY id`,[date,shift])).rows;
  }
  const fuelSales=round(sources.nozzle_readings.reduce((sum,row)=>sum+Number(row.sale_qty)*Number(row.unit_rate ?? 0),0));
  const unpricedLiters=round(sources.nozzle_readings.filter(row=>row.unit_rate==null).reduce((sum,row)=>sum+Number(row.sale_qty),0));
  const credit=sources.contractor_ledger.filter(row=>row.entry_type==='credit');
  const discounts=round(credit.filter(row=>row.category==='fuel').reduce((sum,row)=>sum+Number(row.discount_amount ?? 0),0));
  const fuelCredit=round(credit.filter(row=>row.category==='fuel').reduce((sum,row)=>sum+Number(row.amount),0));
  const lubeCredit=round(credit.filter(row=>row.category==='lube').reduce((sum,row)=>sum+Number(row.amount),0));
  const cashIssued=round(credit.filter(row=>row.category==='cash').reduce((sum,row)=>sum+Number(row.amount),0));
  const productSales=round(sources.sales_entries.reduce((sum,row)=>sum+Number(row.amount),0));
  const actualFuelCollections=round(sources.payments.reduce((sum,row)=>sum+Number(row.amount),0));
  const expectedFuelCollections=round(fuelSales-discounts-fuelCredit);
  const modes=['cash','upi','fleet_card','bank_card','bank_transfer','others'];
  const paymentsByMode=Object.fromEntries(modes.map(mode=>[mode,0]));
  function add(mode:unknown,amount:unknown) {const key=modes.includes(String(mode)) ? String(mode) : 'others';paymentsByMode[key]+=Number(amount);}
  sources.payments.forEach(row=>add(row.payment_mode,row.amount));
  sources.sales_entries.forEach(row=>add(row.mode,row.amount));
  const received=sources.contractor_ledger.filter(row=>row.entry_type==='debit');
  received.forEach(row=>add(row.payment_mode,row.amount));
  for(const mode of modes) paymentsByMode[mode]=round(paymentsByMode[mode]);
  const expenses=round(sources.expenses.reduce((sum,row)=>sum+Number(row.amount),0));
  const cashExpenses=round(sources.expenses.filter(row=>row.payment_mode==='cash').reduce((sum,row)=>sum+Number(row.amount),0));
  const expectedCashWithoutFloat=round(paymentsByMode.cash-cashExpenses-cashIssued);
  const fingerprint=createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  const closure=(await client.query<ShiftClosure>('SELECT * FROM shift_closures WHERE shift_date=$1 AND shift_name=$2',[date,shift])).rows[0] ?? null;
  return {date,shift,fuelSales,productSales,discounts,fuelCredit,lubeCredit,cashIssued,expectedFuelCollections,actualFuelCollections,collectionDifference:round(actualFuelCollections-expectedFuelCollections),expenses,cashExpenses,expectedCashWithoutFloat,contractorPayments:round(received.reduce((sum,row)=>sum+Number(row.amount),0)),paymentsByMode,unpricedLiters,unassignedRecords:Object.values(sources).flat().filter(row=>'shift_name' in row && !row.shift_name).length,fingerprint,closure,status:closure ? closure.fingerprint===fingerprint ? 'closed' : 'needs_review' : 'open'};
}
export async function getReconciliation(date:string,shift:'Day'|'Night'):Promise<ShiftReconciliation> {
  validateShift(date,shift); const client=await pool.connect();
  try {await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const report=await calculate(client,date,shift);await client.query('COMMIT');return report;}
  catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
export async function closeShift(input:{date:string;shift:'Day'|'Night';opening_cash:number;counted_cash:number;notes:string;fingerprint:string},user:AuthUser):Promise<ShiftReconciliation> {
  validateShift(input.date,input.shift);
  if(!Number.isFinite(input.counted_cash) || input.counted_cash<0 || !Number.isFinite(input.opening_cash) || input.opening_cash<0) throw new Error('Enter non-negative opening cash and counted cash');
  if(Math.abs(input.counted_cash-round(input.counted_cash))>0.000001 || Math.abs(input.opening_cash-round(input.opening_cash))>0.000001) throw new Error('Cash values must have at most two decimal places');
  if(typeof input.notes!=='string' || input.notes.length>1000) throw new Error('Notes must be 1000 characters or fewer');
  const client=await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const report=await calculate(client,input.date,input.shift);
    if(report.fingerprint!==input.fingerprint) throw new Error('Records changed while reviewing. Refresh the reconciliation before closing.');
    if(report.unpricedLiters>0) throw new Error('Correct the unpriced nozzle entries with their original fuel rate before closing this shift');
    const cashDifference=round(input.counted_cash-(report.expectedCashWithoutFloat+input.opening_cash));
    if((Math.abs(report.collectionDifference)>0.01 || Math.abs(cashDifference)>0.01 || report.unassignedRecords>0) && input.notes.trim().length<3) throw new Error('Explain the difference or unassigned records before closing the shift');
    const snapshot={...report,closure:null,opening_cash:input.opening_cash,counted_cash:input.counted_cash,cashDifference};
    const result=await client.query(`INSERT INTO shift_closures(shift_date,shift_name,snapshot,fingerprint,counted_cash,notes,closed_by,closed_by_name)
      VALUES($1,$2,$3::jsonb,$4,$5,$6,$7,$8) ON CONFLICT(shift_date,shift_name) DO UPDATE SET snapshot=EXCLUDED.snapshot,fingerprint=EXCLUDED.fingerprint,counted_cash=EXCLUDED.counted_cash,notes=EXCLUDED.notes,closed_by=EXCLUDED.closed_by,closed_by_name=EXCLUDED.closed_by_name,closed_at=NOW(),revision=shift_closures.revision+1 RETURNING *`,[input.date,input.shift,JSON.stringify(snapshot),report.fingerprint,input.counted_cash,input.notes.trim(),user.id,user.name]);
    await recordAudit(client,'shift_closures',result.rows[0].id,report.closure,result.rows[0],{actorId:user.id,actorName:user.name,reason:input.notes.trim() || 'Shift reviewed and balanced'});
    await client.query('COMMIT');
    return {...report,closure:result.rows[0],status:'closed'};
  } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
