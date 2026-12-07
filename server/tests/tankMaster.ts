import assert from 'node:assert/strict';
import type { CurrentShiftContext, TankNozzleInput } from '@pump/shared';
import { pool } from '../src/config';
import { runMigrations } from '../src/database/migrate';
import { addTankNozzle } from '../src/services/tankMasterService';
import { filterTankMappings, tankMappingOptions } from '../../shared/utils/tankMaster';
import { changeHistoryFilter, historyFilterOptions } from '../../client/src/services/history';

type Request = (path: string, body?: unknown, method?: string, status?: number) => Promise<any>;

export async function prepareNormalizedTankSchema(): Promise<void> {
  await pool.query(`CREATE TABLE master_tanks (
    id SERIAL PRIMARY KEY, tank VARCHAR(100) UNIQUE, capacity INTEGER, diameter DECIMAL(10,2),
    length DECIMAL(10,2), radius DECIMAL(10,2), fuel VARCHAR(50), opening_stock INTEGER DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE, machine_no VARCHAR(50));
    CREATE TABLE master_nozzles (id SERIAL PRIMARY KEY, tank_id INTEGER REFERENCES master_tanks(id) ON DELETE CASCADE,
      nozzle VARCHAR(50) NOT NULL, machine_no VARCHAR(50), active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT NOW(), UNIQUE(tank_id,machine_no,nozzle));`);
}

// Called only inside workflows.ts's disposable schema.
export async function verifyTankMaster(request: Request, shift: CurrentShiftContext): Promise<void> {
  const mappings = [
    { tank: 'Petrol', fuel: 'MS', nozzle: 'MS-1', machine_no: '1', active: true },
    { tank: 'Diesel', fuel: 'HSD', nozzle: 'HSD-2', machine_no: '2', active: true },
    { tank: 'Old tank', fuel: 'OLD', nozzle: 'OLD-3', machine_no: '3', active: false },
  ];
  assert.deepEqual(tankMappingOptions(mappings).fuels, ['HSD', 'MS']);
  assert.deepEqual(tankMappingOptions(mappings, { fuel: 'MS' }).tanks, ['Petrol']);
  assert.deepEqual(tankMappingOptions(mappings, { tank: 'Diesel' }).nozzles, ['HSD-2']);
  assert.equal(filterTankMappings(mappings, { fuel: 'MS', nozzle: 'HSD-2' }).length, 0);
  assert.deepEqual(historyFilterOptions(mappings, 'nozzle', { fuel: 'MS' }), ['MS-1']);
  assert.deepEqual(historyFilterOptions(mappings, 'tank', { fuel: 'OLD' }), ['Old tank']);
  assert.deepEqual(changeHistoryFilter({ fuel: 'MS', tank: 'Petrol', nozzle: 'MS-1', category: 'fuel' }, 'fuel', 'HSD'),
    { fuel: 'HSD', category: 'fuel' });

  // These stale rows reproduce catalog drift after reverting code without reverting SQL.
  await pool.query("INSERT INTO fuel_master(name,active) VALUES ('CATALOG-ONLY',TRUE)");
  await pool.query("INSERT INTO machines(machine_name) VALUES ('Machine 999')");
  assert(!(await request('/master/fuels')).fuels.includes('CATALOG-ONLY'));
  assert(!(await request('/master/machines')).machines.includes('Machine 999'));
  assert.deepEqual((await request('/master/machines')).machines, (await request('/payments/machines')).machines);

  const input: TankNozzleInput = { tank: 'Master Test', fuel: 'NEW-FUEL', capacity: 10000,
    diameter: 200, length: 300, radius: 0, opening_stock: 0,
    nozzles: [{ nozzle: 'MASTER-1', machine_no: '77' }, { nozzle: 'MASTER-2', machine_no: '77' }] };
  const created = (await request('/master/tanks', input, 'POST', 201)).tanks;
  assert.equal(created.length, 2);
  assert(created.every((row: any) => Number.isInteger(row.id) && row.radius === 100));
  assert((await request('/master/fuels')).fuels.includes(input.fuel));
  await request('/master/tanks', { ...input, nozzles: [{ nozzle: 'MASTER-3', machine_no: '78' }] }, 'POST', 201);
  await request('/master/tanks', { ...input, capacity: 20000, nozzles: [{ nozzle: 'MASTER-BAD', machine_no: '78' }] }, 'POST', 400);
  for (const invalid of [
    { ...input, tank: 5 }, { ...input, fuel: 5 }, { ...input, nozzles: [null] },
    { ...input, nozzles: [{ nozzle: 'DUP', machine_no: '1' }, { nozzle: ' DUP ', machine_no: '2' }] },
    { ...input, radius: 99 }, { ...input, capacity: 1.5 }, { ...input, opening_stock: 10001 },
    { ...input, diameter: 200.123 },
  ]) await request('/master/tanks', invalid, 'POST', 400);

  // A duplicate in the final row rolls back the earlier row and its catalog changes.
  await request('/master/tanks', { ...input, tank: 'Rolled Back Tank', fuel: 'ROLLED-BACK',
    nozzles: [{ nozzle: 'MASTER-ROLLBACK', machine_no: '79' }, { nozzle: 'MASTER-1', machine_no: '79' }] }, 'POST', 400);
  assert.equal((await pool.query("SELECT 1 FROM tank_nozzle_master WHERE nozzle='MASTER-ROLLBACK'")).rowCount, 0);
  assert.equal((await pool.query("SELECT 1 FROM fuel_master WHERE name='ROLLED-BACK'")).rowCount, 0);

  await request('/master/tanks', { ...input, tank: 'Shared Fuel Tank',
    nozzles: [{ nozzle: 'MASTER-SHARED', machine_no: '80' }] }, 'POST', 201);
  await request('/iocl/fuel-in', { shift_date: shift.shiftDate, tank: input.tank, fuel: input.fuel,
    qty: 10, purpose: 'Purchase' }, 'POST', 201);
  await request('/iocl/fuel-in', { shift_date: shift.shiftDate, tank: input.tank, fuel: 'HSD',
    qty: 10, purpose: 'Purchase' }, 'POST', 400);
  await request('/iocl/nozzle-reading', { shift_date: shift.shiftDate, tank: 'Shared Fuel Tank',
    fuel: input.fuel, nozzle: 'MASTER-1', current_reading: 1 }, 'POST', 400);
  await request('/iocl/dip', { shift_date: shift.shiftDate, tank: input.tank, fuel: 'HSD', dip: 100 }, 'POST', 400);

  // Catalog reconciliation must never rewrite previously saved operational values.
  const savedDip = (await pool.query(`INSERT INTO dip_records(shift_date,tank,fuel,dip,liters)
    VALUES($1,$2,$3,1000,4321.09) RETURNING *`, [shift.shiftDate, input.tank, input.fuel])).rows[0];
  const savedTanks = (await pool.query('SELECT * FROM master_tanks ORDER BY id')).rows;
  await pool.query('DELETE FROM fuel_master WHERE name=$1', [input.fuel]);
  assert((await request('/master/fuels')).fuels.includes(input.fuel));
  await runMigrations();
  await runMigrations();
  assert.deepEqual((await pool.query('SELECT * FROM master_tanks ORDER BY id')).rows, savedTanks);
  assert.deepEqual((await pool.query('SELECT * FROM dip_records WHERE id=$1', [savedDip.id])).rows[0], savedDip);
  assert.equal((await pool.query("SELECT active FROM fuel_master WHERE name='CATALOG-ONLY'")).rows[0].active, false);

  await request('/master/tanks/Master%20Test/active', { active: false }, 'PATCH');
  assert(!(await request('/master/tanks')).tanks.some((row: any) => row.tank === input.tank));
  assert.equal((await request('/master/tanks?includeInactive=true')).tanks.filter((row: any) => row.tank === input.tank).length, 3);
  assert((await request('/master/fuels')).fuels.includes(input.fuel)); // Shared tank keeps the fuel active.
  assert(!(await request('/master/machines')).machines.includes('Machine 77'));
  assert.equal((await pool.query("SELECT 1 FROM machines WHERE machine_name='Machine 77'")).rowCount, 1);
  assert((await request('/iocl')).fuelIn.some((row: any) => row.tank === input.tank));
  await request('/master/tanks', { ...input, nozzles: [{ nozzle: 'MASTER-ARCHIVED', machine_no: '77' }] }, 'POST', 400);
  await request('/iocl/nozzle-reading', { shift_date: shift.shiftDate, nozzle: 'MASTER-1', current_reading: 1 }, 'POST', 400);
  await request('/master/tanks/Shared%20Fuel%20Tank/active', { active: false }, 'PATCH');
  assert(!(await request('/master/fuels')).fuels.includes(input.fuel));
  await request('/master/tanks/Master%20Test/active', { active: true }, 'PATCH');
  assert((await request('/master/fuels')).fuels.includes(input.fuel));
  assert((await request('/master/machines')).machines.includes('Machine 77'));
  assert.deepEqual((await pool.query('SELECT * FROM dip_records WHERE id=$1', [savedDip.id])).rows[0], savedDip);

  const concurrent = await Promise.allSettled([
    addTankNozzle({ ...input, tank: 'Concurrent Tank', nozzles: [{ nozzle: 'RACE-1', machine_no: '81' }] }),
    addTankNozzle({ ...input, tank: 'Concurrent Tank', capacity: 20000, nozzles: [{ nozzle: 'RACE-2', machine_no: '82' }] }),
  ]);
  assert.equal(concurrent.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(concurrent.filter(result => result.status === 'rejected').length, 1);
  assert.equal((await pool.query("SELECT COUNT(DISTINCT capacity)::int AS count FROM master_tanks WHERE tank='Concurrent Tank'")).rows[0].count, 1);

  await pool.query("UPDATE app_users SET role='salesman' WHERE id=1");
  try {
    await request('/master/tanks', input, 'POST', 403);
    await request('/master/tanks/Master%20Test/active', { active: false }, 'PATCH', 403);
  } finally { await pool.query("UPDATE app_users SET role='admin' WHERE id=1"); }
  console.log('PASS master-driven options, new fuels, multiple nozzles, validation, atomic rollback, catalog drift, archive/restore, saved history, concurrent creation and admin permissions');
}
