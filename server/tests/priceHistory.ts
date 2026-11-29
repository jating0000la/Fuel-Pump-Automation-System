import assert from 'node:assert/strict';
import type { CurrentShiftContext } from '@pump/shared';
import { pool } from '../src/config';
import { runMigrations } from '../src/database/migrate';
import { getRateForFuelOnDate } from '../src/models/fuelRateModel';
import { pricingCutoff } from '../src/services/fuelPricing';

type Request = (path: string, body?: unknown, method?: string, status?: number) => Promise<any>;

/** Runs inside workflows.ts's disposable schema, never the application's tables. */
export async function verifyPriceHistory(request: Request, shift: CurrentShiftContext): Promise<void> {
  const fuel = 'PRICE-TEST';
  await pool.query(`INSERT INTO master_tanks(tank,capacity,diameter,length,radius,nozzle,fuel,machine_no,opening_stock,active)
    VALUES ('Price Tank',10000,200,300,100,'P1',$1,'10',1000,TRUE),
           ('Price Tank',10000,200,300,100,'P2',$1,'10',1000,TRUE),
           ('Price Tank',10000,200,300,100,'P3',$1,'10',1000,TRUE),
           ('Price Tank',10000,200,300,100,'P4',$1,'10',1000,TRUE)`, [fuel]);
  const baselineRate=(await pool.query(`INSERT INTO fuel_rates(date,fuel_name,rate,effective_at,created_at)
    VALUES('2020-01-01',$1,100,'2020-01-01T06:00:00+05:30','2020-01-01T06:00:00+05:30'::timestamptz AT TIME ZONE current_setting('TimeZone')) RETURNING id`, [fuel])).rows[0];
  // A months/years-old last entry carries forward without daily rate entry.
  assert.equal((await request('/fuel-rates')).currentRates[fuel].rate,100);
  assert.equal((await request('/fuel-rates')).currentRates[fuel].date,'2020-01-01');
  assert.equal((await request('/fuel-rates',{entries:[{fuelName:fuel,rate:100}]})).saved,0);
  assert.equal((await request('/fuel-rates')).rates.filter((r:any)=>r.fuel_name===fuel).length,1);
  await request('/iocl/nozzle-reading',{shift_date:shift.shiftDate,nozzle:'P1',current_reading:10},'POST',201);
  const first=(await request('/iocl')).nozzleReadings.find((r:any)=>r.nozzle==='P1');
  assert.equal(first.unit_rate,100);
  const contractor=await request('/contractors',{name:'Price History Contractor',contact:'9000000000',fuelDiscounts:{[fuel]:1}},'POST',201);
  const credit={contractorId:contractor.id,entryType:'credit',category:'fuel',fuelName:fuel,quantity:10,amount:1,vehicleNumber:'MH12AB1234',driverName:'Driver',driverContact:'9000000001'};
  const oldCredit=await request('/contractors/ledger',credit,'POST',201);
  assert.equal(oldCredit.rate,99);assert.equal(oldCredit.gross_rate,100);
  assert.equal(oldCredit.discount_per_litre,1);assert.equal(oldCredit.discount_amount,10);assert.equal(oldCredit.amount,990);

  // Changing the master's discount affects subsequent credit only.
  await request(`/contractors/${contractor.id}`,{name:'Price History Contractor',contact:'9000000000',address:'',fuel_discounts:{[fuel]:0.5}},'PATCH');
  const newCredit=await request('/contractors/ledger',credit,'POST',201);
  assert.equal(newCredit.rate,99.5);assert.equal(newCredit.discount_amount,5);assert.equal(newCredit.amount,995);
  let ledger=(await request(`/contractors/ledger?contractorId=${contractor.id}`)).entries;
  assert.equal(ledger.find((r:any)=>r.id===oldCredit.id).amount,990);
  assert.equal(ledger.find((r:any)=>r.id===oldCredit.id).discount_per_litre,1);
  await request(`/contractors/ledger/${oldCredit.id}`,{quantity:20,reference:'Quantity correction',description:''},'PATCH');
  ledger=(await request(`/contractors/ledger?contractorId=${contractor.id}`)).entries;
  assert.equal(ledger.find((r:any)=>r.id===oldCredit.id).amount,1980);
  assert.equal(ledger.find((r:any)=>r.id===oldCredit.id).discount_amount,20);

  // A same-day rate update leaves both the earlier sale and its report unchanged.
  const before=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
  const rangeBefore=await request(`/reports/operations?from=${shift.shiftDate}&to=${shift.shiftDate}`);
  assert.equal((await request('/fuel-rates',{entries:[{fuelName:fuel,rate:101}]})).saved,1);
  const after=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
  const rangeAfter=await request(`/reports/operations?from=${shift.shiftDate}&to=${shift.shiftDate}`);
  assert.equal(after.fuelSales,before.fuelSales);assert.equal(after.fingerprint,before.fingerprint);
  assert.equal(rangeAfter.totalSales.fuelAmount,rangeBefore.totalSales.fuelAmount);
  await request('/iocl/nozzle-reading',{shift_date:shift.shiftDate,nozzle:'P1',current_reading:20},'POST',201);
  let readings=(await request('/iocl')).nozzleReadings.filter((r:any)=>r.nozzle==='P1');
  assert.equal(readings.find((r:any)=>r.id===first.id).unit_rate,100);
  assert.equal(readings.find((r:any)=>r.current_reading===20).unit_rate,101);
  const afterSale=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
  assert.equal(afterSale.fuelSales-before.fuelSales,1010);
  assert.equal((await request('/contractors/ledger',credit,'POST',201)).amount,1005);

  // Correcting a price history row does not retroactively reprice saved entries.
  const latest=(await request('/fuel-rates')).rates.find((r:any)=>r.fuel_name===fuel&&r.rate===101);
  const beforeCorrection=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
  await request(`/fuel-rates/${latest.id}`,{rate:102},'PATCH');
  const afterCorrection=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
  assert.equal(afterCorrection.fuelSales,beforeCorrection.fuelSales);assert.equal(afterCorrection.fingerprint,beforeCorrection.fingerprint);
  await request(`/iocl/nozzle/${first.id}`,{current_reading:11},'PATCH');
  readings=(await request('/iocl')).nozzleReadings.filter((r:any)=>r.nozzle==='P1');
  assert.equal(readings.find((r:any)=>r.id===first.id).unit_rate,100);
  assert.equal(readings.find((r:any)=>r.current_reading===20).unit_rate,101);
  assert.equal((await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`)).fuelSales,beforeCorrection.fuelSales-1);

  // No scheduled/future-effective rate leaks into a current form or carry-forward lookup.
  await pool.query(`INSERT INTO fuel_rates(date,fuel_name,rate,effective_at) VALUES($1,$2,999,NOW()+INTERVAL '1 day')`,[shift.shiftDate,fuel]);
  assert.equal((await request('/fuel-rates')).currentRates[fuel].rate,102);
  assert.equal((await request(`/iocl/nozzle-batch/context?date=${shift.shiftDate}&shift=${shift.shiftName}`)).rows.find((r:any)=>r.nozzle==='P1').rate,102);
  const futureDate=new Date(Date.parse(shift.shiftDate)+3*86400000).toISOString().slice(0,10);
  assert.equal((await getRateForFuelOnDate(fuel,futureDate))?.rate,102);

  // Backdated forms use the selected shift boundary, not a later day's price.
  await request(`/fuel-rates/${baselineRate.id}`,{rate:99},'PATCH');
  const oldContext=await request('/iocl/nozzle-batch/context?date=2020-02-01&shift=Day');
  assert.equal(oldContext.rows.find((r:any)=>r.nozzle==='P2').rate,100);
  const nightRate=(await pool.query(`INSERT INTO fuel_rates(date,fuel_name,rate,effective_at) VALUES('2020-02-01',$1,110,'2020-02-01T20:00:00+05:30') RETURNING id`,[fuel])).rows[0];
  await request('/iocl/nozzle-reading',{shift_date:'2020-02-01',shift_name:'Day',nozzle:'P2',current_reading:10},'POST',201);
  await request('/iocl/nozzle-reading',{shift_date:'2020-02-01',shift_name:'Night',nozzle:'P2',current_reading:20},'POST',201);
  readings=(await request('/iocl')).nozzleReadings.filter((r:any)=>r.nozzle==='P2');
  assert.equal(readings.find((r:any)=>r.shift_name==='Day').unit_rate,100);
  assert.equal(readings.find((r:any)=>r.shift_name==='Night').unit_rate,110);
  let historical=await request('/reports/reconciliation?date=2020-02-01&shift=Day');
  await request('/reports/reconciliation/close',{date:'2020-02-01',shift:'Day',opening_cash:0,counted_cash:0,notes:'Historical test reviewed',fingerprint:historical.fingerprint});
  await request(`/fuel-rates/${nightRate.id}`,{rate:115},'PATCH');
  historical=await request('/reports/reconciliation?date=2020-02-01&shift=Day');
  assert.equal(historical.status,'closed');assert.equal(historical.fuelSales,1000);
  const historicalRange=await request('/reports/operations?from=2020-02-01&to=2020-02-01');
  assert.equal(historicalRange.totalSales.fuelAmount,2100);

  // One-time legacy backfill recovers the original-time rate, excluding later same-day changes.
  const legacy=(await pool.query(`INSERT INTO nozzle_readings(shift_date,shift_name,tank,fuel,nozzle,current_reading,previous_reading,sale_qty)
    VALUES('2020-02-01','Day','Price Tank',$1,'P3',10,0,10) RETURNING id`,[fuel])).rows[0];
  const sameDayLegacy=(await pool.query(`INSERT INTO nozzle_readings(shift_date,shift_name,tank,fuel,nozzle,current_reading,previous_reading,sale_qty,timestamp)
    SELECT shift_date,shift_name,tank,fuel,'P4',10,0,10,timestamp FROM nozzle_readings WHERE id=$1 RETURNING id`,[first.id])).rows[0];
  await runMigrations();
  assert.equal((await pool.query('SELECT unit_rate FROM nozzle_readings WHERE id=$1',[legacy.id])).rows[0].unit_rate,100);
  assert.equal((await pool.query('SELECT unit_rate FROM nozzle_readings WHERE id=$1',[sameDayLegacy.id])).rows[0].unit_rate,100);
  await request(`/fuel-rates/${nightRate.id}`,{rate:120},'PATCH');
  await runMigrations();
  assert.equal((await pool.query('SELECT unit_rate FROM nozzle_readings WHERE id=$1',[legacy.id])).rows[0].unit_rate,100);
  assert.equal((await pool.query('SELECT unit_rate FROM nozzle_readings WHERE id=$1',[sameDayLegacy.id])).rows[0].unit_rate,100);

  // Missing original prices never get silently filled by a later price announcement.
  const unpriced=(await request('/iocl')).nozzleReadings.find((r:any)=>r.nozzle==='N2');
  assert.equal(unpriced.unit_rate,null);
  await request('/fuel-rates',{entries:[{fuelName:'HSD',rate:95}]});
  await runMigrations();
  assert.equal((await pool.query('SELECT unit_rate FROM nozzle_readings WHERE id=$1',[unpriced.id])).rows[0].unit_rate,null);
  await request(`/iocl/nozzle/${unpriced.id}`,{current_reading:unpriced.current_reading,unit_rate:90,reason:'Verified original receipt price'},'PATCH');
  const audit=(await request(`/audit?path=${encodeURIComponent(`/iocl/nozzle/${unpriced.id}`)}`)).entries;
  assert.equal(audit[0].original_value.unit_rate,null);assert.equal(audit[0].corrected_value.unit_rate,90);

  // Even the legacy credit route calculates its own snapshot; client totals cannot override it.
  await request('/contractors/driver-credits',{contractorId:contractor.id,vehicleNumber:'MH12AB1234',driverName:'Driver',driverContact:'9000000001',creditType:'both',cashAmount:100,fuelName:fuel,fuelQty:10,fuelRate:1,discountAmount:999,finalCreditAmount:1});
  const legacyCredit=(await pool.query('SELECT * FROM contractor_driver_credit WHERE contractor_id=$1',[contractor.id])).rows[0];
  assert.equal(legacyCredit.fuel_rate,102);assert.equal(legacyCredit.offer_per_litre,0.5);assert.equal(legacyCredit.final_credit_amount,1115);
  await request(`/contractors/${contractor.id}`,{name:'Price History Contractor',contact:'9000000000',address:'',fuel_discounts:{[fuel]:0.25}},'PATCH');
  assert.equal((await pool.query('SELECT final_credit_amount FROM contractor_driver_credit WHERE id=$1',[legacyCredit.id])).rows[0].final_credit_amount,1115);

  // Product price changes also preserve a legacy sale's amount/price when its item is unchanged.
  const product=(await request('/products',{sku_code:'PRICE-LEGACY',name:'Legacy Price Item',quantity:10,rate:50},'POST',201)).product;
  const oldSale=(await pool.query(`INSERT INTO sales_entries(shift_date,shift_name,product_name,pack_size,quantity,amount,mode,unit_rate)
    VALUES($1,$2,$3,'',1,50,'cash',50) RETURNING id`,[shift.shiftDate,shift.shiftName,product.name])).rows[0];
  await request(`/products/${product.id}`,{sku_code:product.sku_code,name:product.name,quantity:10,rate:60},'PATCH');
  await request(`/products/entries/${oldSale.id}`,{product_id:product.id,quantity:2,mode:'cash'},'PATCH');
  const correctedSale=(await request('/products/entries')).entries.find((r:any)=>r.id===oldSale.id);
  assert.equal(correctedSale.unit_rate,50);assert.equal(correctedSale.amount,100);
  await request('/products/entries',{product_id:product.id,quantity:1,mode:'cash'},'POST',201);
  assert.equal((await request('/products/entries')).entries.find((r:any)=>r.product_id===product.id&&r.id!==oldSale.id).amount,60);

  assert.equal(pricingCutoff('2020-02-01','Day',new Date('2020-02-03T00:00:00Z')),'2020-02-01T12:29:59.999Z');
  assert.equal(pricingCutoff('2020-02-01','Night',new Date('2020-02-03T00:00:00Z')),'2020-02-02T00:29:59.999Z');
  console.log('PASS historical prices/discounts, carry-forward without daily entry, same-day changes, report/closure stability, correction snapshots, future-rate exclusion, legacy backfill and unpriced audit');
}
