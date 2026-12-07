import { createHash } from 'node:crypto';
import type { AuthUser, NozzleBatchContext, NozzleBatchInput, ShiftName } from '@pump/shared';
import { pool } from '../config';
import { validateShift } from './reconciliationService';
import { recordAudit } from '../utils/audit';
import { getEntryFuelRate, pricingCutoff } from './fuelPricing';
import { historicalFuelRateSql } from '../models/fuelRateSql';
const ordering="shift_date, CASE COALESCE(shift_name,'Day') WHEN 'Day' THEN 0 ELSE 1 END, timestamp, id";
export async function getNozzleBatchContext(date:string,shift:ShiftName):Promise<NozzleBatchContext> {
  validateShift(date,shift);
  const rows=(await pool.query(`SELECT t.nozzle,t.tank,t.fuel,t.machine_no AS machine,
    COALESCE(previous.current_reading,0) AS previous,rate.rate,
    EXISTS(SELECT 1 FROM nozzle_readings n WHERE n.nozzle=t.nozzle AND n.shift_date=$1 AND COALESCE(n.shift_name,'Day')=$2) AS recorded
    FROM tank_nozzle_master t
    LEFT JOIN LATERAL(SELECT current_reading FROM nozzle_readings n WHERE n.nozzle=t.nozzle AND
      (n.shift_date<$1 OR (n.shift_date=$1 AND (CASE COALESCE(n.shift_name,'Day') WHEN 'Day' THEN 0 ELSE 1 END)<=(CASE $2 WHEN 'Day' THEN 0 ELSE 1 END)))
      ORDER BY n.shift_date DESC,CASE COALESCE(n.shift_name,'Day') WHEN 'Day' THEN 0 ELSE 1 END DESC,n.timestamp DESC,n.id DESC LIMIT 1) previous ON TRUE
    LEFT JOIN LATERAL(SELECT ${historicalFuelRateSql('$3::timestamptz')} AS rate FROM fuel_rates r WHERE fuel_name=t.fuel AND date<=$1 AND effective_at<=$3::timestamptz ORDER BY date DESC,effective_at DESC,id DESC LIMIT 1) rate ON TRUE
    WHERE t.active=TRUE ORDER BY t.machine_no,t.tank,t.nozzle`,[date,shift,pricingCutoff(date,shift)])).rows;
  return {date,shift,rows};
}
export async function saveNozzleBatch(input:NozzleBatchInput,user:Pick<AuthUser,'id'|'name'>):Promise<{saved:number;replayed:boolean}> {
  validateShift(input.date,input.shift);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.requestId)) throw new Error('Valid batch identifier required');
  if(!Array.isArray(input.entries)||!input.entries.length||input.entries.length>500)throw new Error('Enter between 1 and 500 nozzle readings');
  const seen=new Set<string>();
  for(const entry of input.entries) {
    if(!entry.nozzle||seen.has(entry.nozzle)||!Number.isFinite(entry.current)||entry.current<0||!Number.isFinite(entry.expectedPrevious)||entry.expectedPrevious<0) throw new Error('Each nozzle needs one valid reading and previous value');
    if(Math.abs(entry.current*100-Math.round(entry.current*100))>0.00001) throw new Error('Readings support two decimal places');
    seen.add(entry.nozzle);
  }
  const hash=createHash('sha256').update(JSON.stringify({date:input.date,shift:input.shift,entries:[...input.entries].sort((a,b)=>a.nozzle.localeCompare(b.nozzle))})).digest('hex');
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE nozzle_readings IN SHARE ROW EXCLUSIVE MODE');
    const previousBatch=(await client.query('SELECT * FROM nozzle_reading_batches WHERE request_id=$1',[input.requestId])).rows[0];
    if(previousBatch) {
      if(previousBatch.payload_hash!==hash||previousBatch.entered_by!==user.id)throw new Error('This batch identifier was already used for different readings');
      await client.query('COMMIT');return {saved:previousBatch.saved,replayed:true};
    }
    await client.query('INSERT INTO nozzle_reading_batches(request_id,payload_hash,shift_date,shift_name,entered_by,saved) VALUES($1,$2,$3,$4,$5,$6)',[input.requestId,hash,input.date,input.shift,user.id,input.entries.length]);
    for(const entry of input.entries) {
      const tank=(await client.query('SELECT * FROM tank_nozzle_master WHERE nozzle=$1 AND active=TRUE FOR SHARE',[entry.nozzle])).rows[0];
      if(!tank)throw new Error(`No active Tank Master mapping for ${entry.nozzle}`);
      const chain=(await client.query(`SELECT * FROM nozzle_readings WHERE nozzle=$1 ORDER BY ${ordering}`,[entry.nozzle])).rows;
      const earlier=chain.filter(row=>row.shift_date<input.date||(row.shift_date===input.date&&(row.shift_name!=='Night'||input.shift==='Night')));
      const previous=earlier.length?Number(earlier[earlier.length-1].current_reading):0;
      if(previous!==entry.expectedPrevious)throw new Error(`${entry.nozzle}: previous reading changed from ${entry.expectedPrevious} to ${previous}. Refresh previous readings and review this batch.`);
      if(entry.current<previous)throw new Error(`${entry.nozzle}: current reading cannot be below ${previous}`);
      const price=await getEntryFuelRate(tank.fuel,input.date,input.shift,client);
      const inserted=(await client.query(`INSERT INTO nozzle_readings(shift_date,shift_name,tank,fuel,nozzle,current_reading,previous_reading,sale_qty,batch_id,unit_rate,fuel_rate_id,pricing_captured_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW()) RETURNING id`,[input.date,input.shift,tank.tank,tank.fuel,entry.nozzle,entry.current,previous,entry.current-previous,input.requestId,price?.rate ?? null,price?.id ?? null])).rows[0];
      const updatedChain=(await client.query(`SELECT * FROM nozzle_readings WHERE nozzle=$1 ORDER BY ${ordering}`,[entry.nozzle])).rows;
      let meter=0;
      for(const row of updatedChain) {
        const sale=Number(row.current_reading)-meter;
        if(sale<0)throw new Error(`${entry.nozzle}: this reading would exceed a later saved reading`);
        if(Number(row.previous_reading)!==meter||Number(row.sale_qty)!==sale) {
          await client.query('UPDATE nozzle_readings SET previous_reading=$1,sale_qty=$2 WHERE id=$3',[meter,sale,row.id]);
          if(row.id!==inserted.id)await recordAudit(client,'nozzle_readings',row.id,row,{...row,previous_reading:meter,sale_qty:sale},{actorId:user.id,actorName:user.name,reason:`Reading added for ${input.date} ${input.shift}`});
        }
        meter=Number(row.current_reading);
      }
    }
    await client.query('COMMIT');return {saved:input.entries.length,replayed:false};
  } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
