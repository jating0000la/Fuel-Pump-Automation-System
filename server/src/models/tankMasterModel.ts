import { pool } from '../config';
import type { PoolClient } from 'pg';
import type { MasterTank, TankNozzleInput } from '@pump/shared';
import { usesSeparateNozzles } from '../database/tankMasterSchema';

export async function getTankMaster(includeInactive = false): Promise<MasterTank[]> {
  const result = await pool.query<MasterTank>(
    `SELECT id, tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock, active
     FROM tank_nozzle_master
     WHERE ($1::boolean OR active = TRUE)
     ORDER BY tank, nozzle`,
    [includeInactive],
  );
  return result.rows;
}

export async function getActiveFuelNames(client?: PoolClient): Promise<string[]> {
  const result = await (client ?? pool).query<{ name: string }>(
    `SELECT DISTINCT fuel AS name FROM tank_nozzle_master
     WHERE active = TRUE AND NULLIF(BTRIM(fuel), '') IS NOT NULL ORDER BY name`,
  );
  return result.rows.map(row => row.name);
}

export async function getActiveMachineNames(): Promise<string[]> {
  const result = await pool.query<{ machine_name: string }>(
    `SELECT DISTINCT 'Machine ' || BTRIM(machine_no) AS machine_name FROM tank_nozzle_master
     WHERE active = TRUE AND NULLIF(BTRIM(machine_no), '') IS NOT NULL ORDER BY machine_name`,
  );
  return result.rows.map(row => row.machine_name);
}

export async function syncTankCatalogs(client: PoolClient): Promise<void> {
  await client.query(`
    INSERT INTO fuel_master (name, display_order, active)
    SELECT fuel, ROW_NUMBER() OVER (ORDER BY fuel)::integer
      + COALESCE((SELECT MAX(display_order) FROM fuel_master), -1), TRUE
    FROM (SELECT DISTINCT fuel FROM tank_nozzle_master
      WHERE active = TRUE AND NULLIF(BTRIM(fuel), '') IS NOT NULL) AS mapped
    ON CONFLICT (name) DO NOTHING
  `);
  await client.query(`
    UPDATE fuel_master AS fuel SET active = EXISTS (
      SELECT 1 FROM tank_nozzle_master AS tank WHERE tank.fuel = fuel.name AND tank.active = TRUE
    ) WHERE active IS DISTINCT FROM EXISTS (
      SELECT 1 FROM tank_nozzle_master AS tank WHERE tank.fuel = fuel.name AND tank.active = TRUE
    )
  `);
  await client.query(`
    INSERT INTO machines (machine_name)
    SELECT DISTINCT 'Machine ' || BTRIM(machine_no)
    FROM tank_nozzle_master
    WHERE active = TRUE AND NULLIF(BTRIM(machine_no), '') IS NOT NULL
    ON CONFLICT (machine_name) DO NOTHING
  `);
}

export async function createTankNozzle(input: TankNozzleInput): Promise<MasterTank[]> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize changes across tank creation and archive/restore, including new tank names.
    await client.query('LOCK TABLE master_tanks IN SHARE ROW EXCLUSIVE MODE');
    const separateNozzles = await usesSeparateNozzles(client);
    if (separateNozzles) await client.query('LOCK TABLE master_nozzles IN SHARE ROW EXCLUSIVE MODE');
    const existingTank = await client.query<MasterTank>(
      'SELECT * FROM master_tanks WHERE tank = $1 ORDER BY id',
      [input.tank],
    );
    if (existingTank.rows.length && !existingTank.rows.some((row) => row.active)) {
      throw new Error('This tank is archived. Restore it before adding another nozzle.');
    }
    if (existingTank.rows.length) {
      const sameDetails = existingTank.rows.every(current => Number(current.capacity) === input.capacity
        && Number(current.diameter) === input.diameter
        && Number(current.length) === input.length
        && Number(current.radius) === input.radius
        && current.fuel === input.fuel
        && Number(current.opening_stock) === input.opening_stock && current.active);
      if (!sameDetails) {
        throw new Error('Nozzles on one tank must use the same capacity, dimensions, fuel, and opening stock.');
      }
    }

    let tankId = existingTank.rows[0]?.id;
    if (separateNozzles && !tankId) {
      tankId = (await client.query<{ id: number }>(
        `INSERT INTO master_tanks (tank,capacity,diameter,length,radius,fuel,opening_stock,active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING id`,
        [input.tank,input.capacity,input.diameter,input.length,input.radius,input.fuel,input.opening_stock],
      )).rows[0].id;
    }
    const inserted: MasterTank[] = [];
    for (const nozzle of input.nozzles) {
      const nozzleExists = await client.query(
        'SELECT 1 FROM tank_nozzle_master WHERE nozzle = $1',
        [nozzle.nozzle],
      );
      if (nozzleExists.rowCount) throw new Error(`Nozzle ${nozzle.nozzle} is already registered.`);

      if (separateNozzles) {
        await client.query('INSERT INTO master_nozzles (tank_id,nozzle,machine_no,active) VALUES ($1,$2,$3,TRUE)',
          [tankId,nozzle.nozzle,nozzle.machine_no]);
        inserted.push((await client.query<MasterTank>('SELECT * FROM tank_nozzle_master WHERE nozzle=$1', [nozzle.nozzle])).rows[0]);
        continue;
      }

      const result = await client.query<MasterTank>(
        `INSERT INTO master_tanks
         (tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)
         RETURNING id, tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock, active`,
        [
          input.tank,
          input.capacity,
          input.diameter,
          input.length,
          input.radius,
          nozzle.nozzle,
          input.fuel,
          nozzle.machine_no,
          input.opening_stock,
        ],
      );
      inserted.push(result.rows[0]);
    }

    await syncTankCatalogs(client);
    await client.query('COMMIT');
    return inserted;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function setTankActive(tankName: string, active: boolean): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE master_tanks IN SHARE ROW EXCLUSIVE MODE');
    const result = await client.query(
      'UPDATE master_tanks SET active = $2 WHERE tank = $1 RETURNING id',
      [tankName, active],
    );
    if (!result.rowCount) throw new Error(`Tank not found: ${tankName}`);
    await syncTankCatalogs(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
