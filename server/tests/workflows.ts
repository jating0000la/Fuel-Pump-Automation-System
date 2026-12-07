import workRoutes from '../src/routes/workRoutes';
import { verifyPriceHistory } from './priceHistory';
import { verifyTankMaster, prepareNormalizedTankSchema } from './tankMaster';
import { addTankNozzle, setTankActive } from '../src/services/tankMasterService';
import { draftKey, parseDraft } from '../../client/src/services/drafts';
import auditRoutes from '../src/routes/auditRoutes';
import reportRoutes from '../src/routes/reportRoutes';
import { filterHistory, csvValue } from '../../client/src/services/history';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import express from 'express';
import { pool } from '../src/config';
import { runMigrations } from '../src/database/migrate';
import { createAuthToken } from '../src/middleware/authMiddleware';
import contractorRoutes from '../src/routes/contractorRoutes';
import productRoutes from '../src/routes/productRoutes';
import expenseRoutes from '../src/routes/expenseRoutes';
import paymentRoutes from '../src/routes/paymentRoutes';
import fuelRateRoutes from '../src/routes/fuelRateRoutes';
import ioclRoutes from '../src/routes/ioclRoutes';
import masterRoutes from '../src/routes/masterRoutes';
import { getCurrentShiftContext } from '../src/utils/date';
import { getOperationsReport } from '../src/services/reportService';
import { calculateDipLiters } from '../../shared/utils/dip';

// Each run owns a fresh schema; existing pump data is never touched.
async function main() {
  assert.equal(calculateDipLiters(100,300,100),4712.39);
  assert.equal(calculateDipLiters(100,300,200),9424.78);
  assert.throws(() => calculateDipLiters(100,300,200.1));
  const schema = `workflow_test_${randomUUID().replaceAll('-', '')}`;
  assert.match(schema, /^workflow_test_[a-f0-9]{32}$/);
  const admin = new Pool({ ...pool.options, max: 1 });
  let listener: ReturnType<express.Express['listen']> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    pool.options.options = `-c search_path=${schema}`;
    if (process.env.TANK_SCHEMA_LAYOUT === 'normalized') await prepareNormalizedTankSchema();
    await runMigrations();
    const shift = getCurrentShiftContext();
    await pool.query("INSERT INTO app_users(username,name,password_hash,role) VALUES ('test','Test Admin','unused','admin')");
    for (const [tank,nozzle,fuel,machine] of [['Tank A','N1','MS','1'],['Tank B','N2','HSD','2'],['Archived','N3','OLD','3']]) {
      await addTankNozzle({tank,capacity:10000,diameter:200,length:300,radius:100,fuel,opening_stock:1000,nozzles:[{nozzle,machine_no:machine}]});
    }
    await setTankActive('Archived',false);
    await pool.query(`INSERT INTO fuel_master(name,display_order,active)
      VALUES ('MS',0,TRUE),('HSD',1,TRUE),('OLD',2,FALSE) ON CONFLICT(name) DO UPDATE SET active=EXCLUDED.active`);
    const app = express(); app.use(express.json());
    for (const [path, router] of Object.entries({contractors:contractorRoutes, products:productRoutes, expenses:expenseRoutes, payments:paymentRoutes, 'fuel-rates':fuelRateRoutes, iocl:ioclRoutes, master:masterRoutes, audit:auditRoutes, reports:reportRoutes, work:workRoutes})) app.use(`/api/${path}`,router);
    listener = app.listen(0,'127.0.0.1');
    await new Promise<void>(resolve => listener!.once('listening',resolve));
    const address=listener.address(); assert(address && typeof address !== 'string');
    const token=createAuthToken({id:1,username:'test',name:'Test Admin',role:'admin'});
    async function request(path:string, body?:unknown, method=body ? 'POST' : 'GET', status=200) {
      if(method==='PATCH' && body && !('reason' in (body as object))) body={...(body as object),reason:'Correcting test entry'};
      const response=await fetch(`http://127.0.0.1:${address.port}/api${path}`,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body === undefined ? undefined : JSON.stringify(body)});
      const result=await response.json() as any;
      assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(result)}`);
      return result.data;
    }
    assert.deepEqual((await request('/master/fuels')).fuels,['HSD','MS']);
    assert.deepEqual((await request('/payments/machines')).machines,['Machine 1','Machine 2']);
    const addedTank=await request('/master/tanks',{
      tank:'Tank C',capacity:10000,diameter:200,length:300,radius:100,fuel:'MS',opening_stock:1000,
      nozzles:[{nozzle:'N4',machine_no:'3'},{nozzle:'N5',machine_no:'4'}],
    },'POST',201);
    assert.deepEqual(addedTank.tanks.map((row:any)=>[row.nozzle,row.machine_no]),[['N4','3'],['N5','4']]);
    const tankRows=await request('/master/tanks');
    assert.equal(tankRows.tanks.filter((row:any)=>row.tank==='Tank C').length,2);
    await request('/master/tanks',{
      tank:'Tank D',capacity:10000,diameter:200,length:300,radius:100,fuel:'MS',opening_stock:1000,
      nozzles:[{nozzle:'N6',machine_no:'5'},{nozzle:'N1',machine_no:'6'}],
    },'POST',400);
    assert.equal((await request('/master/tanks')).tanks.some((row:any)=>row.tank==='Tank D'),false);
    await request('/fuel-rates',{entries:[{fuelName:'MS',rate:100,date:shift.shiftDate}]});
    const rates=await request('/fuel-rates'); assert.equal(rates.currentRates.MS.rate,100); assert.match(rates.currentRates.MS.date,/^\d{4}-\d{2}-\d{2}$/); assert.equal(typeof rates.rates[0].rate,'number');
    await request('/fuel-rates',{entries:[{fuelName:'HSD',rate:90},{fuelName:'OLD',rate:90}]},'POST',400);
    assert.equal((await request('/fuel-rates')).rates.length,1);
    const contractor=await request('/contractors',{name:'Test Contractor',contact:'9876543210',fuelDiscounts:{MS:2}},'POST',201);
    await request('/contractors/vehicles',{contractorId:contractor.id,vehicleNumber:'mh-12-ab-1234',driverName:'Driver',driverContact:'9876543210'});
    await request('/contractors/vehicles',{contractorId:contractor.id,vehicleNumber:'invalid',driverName:'Driver'},'POST',400);
    let contractors=await request('/contractors'); assert.equal(contractors.contractors[0].fuel_discounts.MS,2); assert.equal(contractors.vehicles[0].vehicle_number,'MH12AB1234');
    await request('/contractors/ledger',{contractorId:contractor.id,entryType:'credit',category:'fuel',fuelName:'MS',vehicleNumber:'MH12AB1234',quantity:20,amount:1},'POST',201);
    await request('/contractors/payments',{contractorId:contractor.id,amount:500,paymentMode:'upi',reference:'Received'});
    let ledger=await request('/contractors/ledger'); assert.equal(ledger.summaries[0].balance,1460); assert.equal(ledger.entries.find((r:any)=>r.entry_type==='credit').discount_amount,40); assert.equal(ledger.entries.find((r:any)=>r.entry_type==='credit').driver_name,null); assert.equal(ledger.entries.find((r:any)=>r.entry_type==='credit').driver_contact,null); assert.equal(ledger.entries[0].balance,1460);
    contractors=await request('/contractors'); assert.equal(contractors.payments.length,1); assert.equal(typeof contractors.payments[0].amount,'number');
    const credit=ledger.entries.find((r:any)=>r.entry_type==='credit');
    await request(`/contractors/ledger/${credit.id}`,{quantity:10,reference:'Corrected',description:''},'PATCH');
    await request(`/contractors/payments/${contractors.payments[0].id}`,{amount:600,payment_mode:'cash',reference:'Corrected payment'},'PATCH');
    ledger=await request('/contractors/ledger'); assert.equal(ledger.summaries[0].balance,380); assert.equal(ledger.entries.find((r:any)=>r.entry_type==='credit').discount_amount,20);
    // Re-running migrations must not duplicate payments in the ledger.
    await runMigrations(); assert.equal((await request('/contractors/ledger')).entries.length,2);
    console.log('PASS contractor discounts, vehicle regex, payments, running balance, corrections, idempotent migration');

    const product=(await request('/products',{sku_code:'TEST-1',name:'Test Oil',quantity:20,rate:75},'POST',201)).product;
    await request('/products/entries',{product_id:product.id,quantity:2,mode:'cash',amount:1},'POST',201);
    let sales=(await request('/products/entries')).entries; assert.equal(sales[0].amount,150); assert.equal((await request('/products')).products[0].quantity,18);
    await request(`/products/${product.id}`,{sku_code:'TEST-1',name:'Test Oil',quantity:18,rate:90},'PATCH');
    await request(`/products/entries/${sales[0].id}`,{product_id:product.id,quantity:4,mode:'upi'},'PATCH');
    assert.equal((await request('/products')).products[0].quantity,16); assert.equal((await request('/products/entries')).entries[0].amount,300);
    await request(`/products/entries/${sales[0].id}`,{product_id:product.id,quantity:100,mode:'cash'},'PATCH',400);
    assert.equal((await request('/products')).products[0].quantity,16);
    await request('/products/entries',{product_id:product.id,quantity:100,mode:'cash'},'POST',400);
    const raceProduct=(await request('/products',{sku_code:'RACE',name:'Last item',quantity:1,rate:10},'POST',201)).product;
    const races=await Promise.allSettled([request('/products/entries',{product_id:raceProduct.id,quantity:1,mode:'cash'},'POST',201),request('/products/entries',{product_id:raceProduct.id,quantity:1,mode:'cash'},'POST',201)]);
    assert.equal(races.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await request('/products')).products.find((r:any)=>r.id===raceProduct.id).quantity,0);
    console.log('PASS catalogue, server-calculated sales, stock updates, original price retained, correction rollback, concurrent overselling rejection');

    await request('/expenses',{category:'Maintenance',description:'Test expense',amount:25,payment_mode:'cash'},'POST',201);
    const expense=(await request('/expenses')).expenses[0];
    await request(`/expenses/${expense.id}`,{category:'Maintenance',description:'Corrected',amount:30,payment_mode:'upi'},'PATCH');
    assert.equal((await request('/expenses')).expenses[0].amount,30);
    await pool.query("INSERT INTO expenses(shift_date,category,description,amount,payment_mode) SELECT CURRENT_DATE,'Test','Full history',1,'cash' FROM generate_series(1,205)");
    assert.equal((await request('/expenses')).expenses.length,206);
    await request('/payments',{entries:[{machine:'Machine 1',mode:'cash',amount:100,entered_by:'Sales Person',fuel_amounts:{MS:100}}]});
    const payment=(await request('/payments')).entries[0];
    await request(`/payments/${payment.id}`,{amount:100,payment_mode:'upi',entered_by:'Corrected Person',fuel_amounts:{MS:150}},'PATCH');
    assert.equal((await request('/payments')).entries[0].amount,150);
    await request('/payments',{entries:[{machine:'Machine 1',mode:'cash',amount:100,entered_by:'Sales Person',fuel_amounts:{HSD:100}}]},'POST',400);
    console.log('PASS persisted expense history beyond 200 rows, expense corrections, salesperson and mapped collection breakdown');

    await request('/iocl/fuel-in',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'HSD',qty:100,purpose:'Purchase',invoice_no:'INV-1'},'POST',400);
    await request('/iocl/fuel-in',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',qty:100,purpose:'Purchase',invoice_no:'INV-1'},'POST',201);
    await request('/iocl/fuel-in',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',nozzle:'N1',qty:5,purpose:'Testing'},'POST',201);
    await request('/iocl/fuel-in',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',nozzle:'N2',qty:5,purpose:'Testing'},'POST',400);
    let inventory=await request('/iocl'); assert.equal(inventory.fuelIn.length,1); assert.equal(inventory.fuelTesting.length,1); assert.equal(inventory.fuelIn[0].fuel,'MS'); assert.equal(typeof inventory.fuelIn[0].qty,'number');
    await request('/iocl/nozzle-reading',{shift_date:shift.shiftDate,nozzle:'N1',current_reading:100},'POST',201);
    await request('/iocl/nozzle-reading',{shift_date:shift.shiftDate,nozzle:'N1',current_reading:130},'POST',201);
    inventory=await request('/iocl');
    const first=inventory.nozzleReadings.find((r:any)=>r.current_reading===100);
    await request(`/iocl/nozzle/${first.id}`,{current_reading:110},'PATCH');
    inventory=await request('/iocl'); assert.equal(inventory.nozzleReadings.find((r:any)=>r.current_reading===130).sale_qty,20);
    await request(`/iocl/nozzle/${first.id}`,{current_reading:200},'PATCH',400);
    assert.equal((await request('/iocl')).nozzleReadings.find((r:any)=>r.id===first.id).current_reading,110);
    await request(`/iocl/testing/${inventory.fuelTesting[0].id}`,{qty:6},'PATCH');
    await request('/iocl/dip',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',dip:100},'POST',201);
    const highDip=await request('/iocl/dip',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',dip:1440},'POST',201);
    assert.equal(highDip.liters,calculateDipLiters(100,300,144));
    await request('/iocl/dip',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',dip:2001},'POST',400);
    inventory=await request('/iocl'); const dip=inventory.dipRecords.find((row:any)=>row.dip===100);
    await request(`/iocl/dip/${dip.id}`,{dip:200},'PATCH');
    assert((await request('/iocl')).dipRecords.find((row:any)=>row.id===dip.id).liters > dip.liters);
    const report=await getOperationsReport(shift.shiftDate,shift.shiftDate);
    const stock=report.tankStocks.find(r=>r.tank==='Tank A')!;
    assert.equal(stock.received,100); assert.equal(stock.testing,6); assert.equal(stock.closing_stock,964); assert.equal(report.creditSales.outstanding,380);
    console.log('PASS unified Purchase/Testing, tank mapping, numeric responses, inventory correction chains, dip recalculation, report totals');
    const expenseAudit=(await request(`/audit?path=${encodeURIComponent(`/expenses/${expense.id}`)}`)).entries;
    assert.equal(expenseAudit[0].actor_id,1);assert.equal(expenseAudit[0].original_value.amount,25);assert.equal(expenseAudit[0].corrected_value.amount,30);assert.equal(expenseAudit[0].reason,'Correcting test entry');
    const auditCount=(await request('/audit')).entries.length;
    await request(`/expenses/${expense.id}`,{category:'Maintenance',description:'Rejected',amount:40,payment_mode:'cash',reason:''},'PATCH',400);
    assert.equal((await request('/audit')).entries.length,auditCount);
    await request(`/iocl/nozzle/${first.id}`,{current_reading:250,reason:'Invalid correction'},'PATCH',400);
    assert.equal((await request('/audit')).entries.length,auditCount);
    await pool.query("INSERT INTO app_users(username,name,password_hash,role,permissions) VALUES ('expenses-only','Expense User','unused','salesman','[\"expenses\"]')");
    const limited=createAuthToken({id:2,username:'expenses-only',name:'Expense User',role:'salesman'});
    const denied=await fetch(`http://127.0.0.1:${address.port}/api/audit?path=${encodeURIComponent(`/products/${product.id}`)}`,{headers:{Authorization:`Bearer ${limited}`}});
    assert.equal(denied.status,403);
    const beforePartial=(await request('/contractors/ledger')).summaries[0].balance;
    await request('/contractors/ledger',{contractorId:contractor.id,entryType:'credit',category:'cash',vehicleNumber:'MH12AB1234',driverName:'Driver',driverContact:'9876543210',amount:100,paidAmount:20,paymentMode:'upi'},'POST',201);
    assert.equal((await request('/contractors/ledger')).summaries[0].balance,beforePartial+80);
    assert.equal((await request('/contractors')).payments.length,2);
    console.log('PASS auditable corrections with actor/reason, audit rollback and permissions, atomic partial payment');

    let review=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
    assert.equal(review.fuelSales,13000);assert.equal(review.discounts,20);assert.equal(review.fuelCredit,980);assert.equal(review.actualFuelCollections,150);assert.equal(review.expectedFuelCollections,12000);assert.equal(review.collectionDifference,-11850);
    assert.equal(review.status,'open');
    const closeBody={date:shift.shiftDate,shift:shift.shiftName,opening_cash:100,counted_cash:review.expectedCashWithoutFloat+100,notes:'',fingerprint:review.fingerprint};
    await request('/reports/reconciliation/close',closeBody,'POST',400);
    review=await request('/reports/reconciliation/close',{...closeBody,notes:'Collection discrepancy investigated'},'POST');
    assert.equal(review.status,'closed');assert.equal(review.closure.revision,1);
    assert.equal((await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`)).status,'closed');
    await request(`/expenses/${expense.id}`,{category:'Maintenance',description:'After close',amount:31,payment_mode:'upi'},'PATCH');
    const changed=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
    assert.equal(changed.status,'needs_review');
    await request('/reports/reconciliation/close',{...closeBody,notes:'Stale review'},'POST',400);
    const reclosed=await request('/reports/reconciliation/close',{...closeBody,notes:'Updated review after correction',fingerprint:changed.fingerprint},'POST');
    assert.equal(reclosed.closure.revision,2);
    const otherShift=shift.shiftName==='Day'?'Night':'Day';
    const other=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${otherShift}`);assert.equal(other.fuelSales,0);assert.equal(other.actualFuelCollections,0);
    const deniedClose=await fetch(`http://127.0.0.1:${address.port}/api/reports/reconciliation/close`,{method:'POST',headers:{Authorization:`Bearer ${limited}`,'Content-Type':'application/json'},body:JSON.stringify(closeBody)});assert.equal(deniedClose.status,403);
    console.log('PASS per-shift reconciliation, discrepancy explanations, review revision, stale snapshot rejection, close permissions');
    const filtered=filterHistory([{shift_date:'2026-11-28',fuel:'MS',machine:'Machine 1',amount:10},{shift_date:'2026-11-29',fuel:'HSD',machine:'Machine 2',amount:20}],{search:'machine 2',from:'2026-11-29',to:'2026-11-29',dateKey:'shift_date',filters:{fuel:'HSD'}});
    assert.equal(filtered.length,1);assert.equal(filtered[0].amount,20);assert.equal(csvValue('=SUM(A1)'),`"'=SUM(A1)"`);assert.equal(csvValue('one,"two"'),`"one,""two"""`);
    console.log('PASS combined history search/date/category filters and CSV escaping');
    await request('/iocl/fuel-in',{shift_date:shift.shiftDate,tank:'Tank A',fuel:'MS',nozzle:'N1',qty:1,purpose:'Testing'},'POST',201);
    const removable=(await request('/iocl')).fuelTesting.find((row:any)=>row.qty===1);
    await request('/iocl/void/testing',{id:removable.id,reason:''},'POST',400);
    assert((await request('/iocl')).fuelTesting.some((row:any)=>row.id===removable.id));
    await request('/iocl/void/testing',{id:removable.id,reason:'Duplicate testing entry'},'POST');
    const removal=(await request(`/audit?path=${encodeURIComponent(`/iocl/testing/${removable.id}`)}`)).entries;
    assert.equal(removal[0].original_value.qty,1);assert.equal(removal[0].corrected_value,null);assert.equal(removal[0].actor_name,'Test Admin');
    await request('/iocl/nozzle-reading',{shift_date:shift.shiftDate,nozzle:'N2',current_reading:5},'POST',201);
    const unpriced=await request(`/reports/reconciliation?date=${shift.shiftDate}&shift=${shift.shiftName}`);
    assert.equal(unpriced.unpricedLiters,5);
    await request('/reports/reconciliation/close',{...closeBody,notes:'Missing fuel rate',fingerprint:unpriced.fingerprint},'POST',400);
    console.log('PASS audited removals, required removal reasons, and missing-rate close protection');
    await addTankNozzle({tank:'Batch Tank',capacity:10000,diameter:200,length:300,radius:100,fuel:'MS',opening_stock:1000,
      nozzles:[{nozzle:'B1',machine_no:'9'},{nozzle:'B2',machine_no:'9'}]});
    const context=await request(`/iocl/nozzle-batch/context?date=${shift.shiftDate}&shift=${shift.shiftName}`);
    assert.equal(context.rows.find((row:any)=>row.nozzle==='B1').previous,0);assert.equal(context.rows.find((row:any)=>row.nozzle==='B1').rate,100);
    const batch={requestId:randomUUID(),date:shift.shiftDate,shift:shift.shiftName,entries:[{nozzle:'B1',current:10,expectedPrevious:0},{nozzle:'B2',current:20,expectedPrevious:0}]};
    const savedBatch=await request('/iocl/nozzle-batch',batch,'POST',201);assert.equal(savedBatch.saved,2);assert.equal(savedBatch.replayed,false);
    const replay=await request('/iocl/nozzle-batch',batch,'POST',201);assert.equal(replay.replayed,true);
    assert.equal((await request('/iocl')).nozzleReadings.filter((row:any)=>['B1','B2'].includes(row.nozzle)).length,2);
    await request('/iocl/nozzle-batch',{...batch,entries:[{nozzle:'B1',current:11,expectedPrevious:0}]},'POST',400);
    await request('/iocl/nozzle-batch',{...batch,requestId:randomUUID(),entries:[{nozzle:'B1',current:15,expectedPrevious:10},{nozzle:'B2',current:10,expectedPrevious:20}]},'POST',400);
    assert.equal((await request('/iocl')).nozzleReadings.find((row:any)=>row.nozzle==='B1').current_reading,10);
    await request('/iocl/nozzle-batch',{...batch,requestId:randomUUID(),entries:[{nozzle:'B1',current:15,expectedPrevious:0}]},'POST',400);
    await request('/iocl/nozzle-batch',{...batch,requestId:randomUUID(),entries:[{nozzle:'B1',current:15,expectedPrevious:10}]},'POST',201);
    assert.equal((await request('/iocl')).nozzleReadings.filter((row:any)=>row.nozzle==='B1').reduce((sum:number,row:any)=>sum+row.sale_qty,0),15);
    const today=await request('/work/today');assert.equal(today.shift.shiftDate,shift.shiftDate);assert(!today.missingReadings.some((row:any)=>row.nozzle==='B1'));assert(today.missingRates.includes('HSD'));assert(!today.missingRates.includes('OLD'));
    assert(today.reviews.some((row:any)=>row.date===shift.shiftDate&&row.shift===shift.shiftName));
    const limitedTodayResponse=await fetch(`http://127.0.0.1:${address.port}/api/work/today`,{headers:{Authorization:`Bearer ${limited}`}});
    const limitedToday=(await limitedTodayResponse.json() as any).data;assert.equal(limitedToday.missingReadings.length,0);assert.equal(limitedToday.missingRates.length,0);assert.equal(limitedToday.reviews.length,0);
    // A backdated Day reading must recalculate the later Night delta.
    const historical='2026-10-01';
    await request('/iocl/nozzle-batch',{requestId:randomUUID(),date:historical,shift:'Night',entries:[{nozzle:'B1',current:8,expectedPrevious:0}]},'POST',201);
    await request('/iocl/nozzle-batch',{requestId:randomUUID(),date:historical,shift:'Day',entries:[{nozzle:'B1',current:5,expectedPrevious:0}]},'POST',201);
    const historicalRows=(await request('/iocl')).nozzleReadings.filter((row:any)=>row.nozzle==='B1'&&row.shift_date===historical);
    assert.equal(historicalRows.find((row:any)=>row.shift_name==='Night').sale_qty,3);
    const operatorAudit=(await request(`/audit?path=${encodeURIComponent(`/iocl/nozzle/${historicalRows.find((row:any)=>row.shift_name==='Night').id}`)}`)).entries;
    assert.equal(operatorAudit[0].actor_id,1);
    console.log('PASS atomic multi-nozzle entry, stale value rejection, retry idempotency, shift chronology, permission-aware daily tasks');
    const key=draftKey(1,'expense','2026-11-29:Night');
    const draft={version:1,key,userId:1,name:'expense',label:'Expense',page:'/expenses',scope:'2026-11-29:Night',savedAt:new Date().toISOString(),value:{amount:'20'}};
    assert.equal(parseDraft<{amount:string}>(JSON.stringify(draft),key,1)?.value.amount,'20');
    assert.equal(parseDraft(JSON.stringify(draft),key,2),null);assert.equal(parseDraft('invalid',key,1),null);assert.notEqual(draftKey(1,'expense','2026-11-29:Night'),draftKey(1,'expense','2026-11-29:Day'));
    assert.equal(parseDraft(JSON.stringify({...draft,page:'//example.com'}),key,1),null);
    console.log('PASS draft user/shift isolation and damaged draft handling');
    await verifyPriceHistory(request,shift);
    await verifyTankMaster(request,shift);
    console.log('All workflow regression checks passed.');
  } finally {
    if (listener) await new Promise<void>((resolve,reject) => listener!.close(error => error ? reject(error) : resolve()));
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
