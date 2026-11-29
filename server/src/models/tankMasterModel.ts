import { pool } from '../config';
import type { PoolClient } from 'pg';
import type { MasterTank, TankNozzleInput } from '@pump/shared';

export async function getTankMaster(includeInactive = false): Promise<MasterTank[]> {
  const result = await pool.query<MasterTank>(
    `SELECT tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock, active
     FROM master_tanks
     WHERE ($1::boolean OR active = TRUE)
     ORDER BY tank, nozzle`,
    [includeInactive],
  );
  return result.rows;
}

export async function syncActiveMachines(client: PoolClient): Promise<void> {
  await client.query(`
    INSERT INTO machines (machine_name)
    SELECT DISTINCT 'Machine ' || BTRIM(machine_no)
    FROM master_tanks
    WHERE active = TRUE AND NULLIF(BTRIM(machine_no), '') IS NOT NULL
    ON CONFLICT (machine_name) DO NOTHING
  `);
  await client.query(`
    DELETE FROM machines AS machine
    WHERE machine.machine_name LIKE 'Machine %'
      AND NOT EXISTS (
        SELECT 1
        FROM master_tanks AS tank
        WHERE tank.active = TRUE
          AND NULLIF(BTRIM(tank.machine_no), '') IS NOT NULL
          AND machine.machine_name = 'Machine ' || BTRIM(tank.machine_no)
      )
  `);
}

export async function createTankNozzle(input: TankNozzleInput): Promise<MasterTank> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingTank = await client.query<MasterTank>(
      'SELECT * FROM master_tanks WHERE tank = $1 ORDER BY id',
      [input.tank],
    );
    if (existingTank.rows.length && !existingTank.rows.some((row) => row.active)) {
      throw new Error('This tank is archived. Restore it before adding another nozzle.');
    }
    if (existingTank.rows.length) {
      const current = existingTank.rows[0];
      const sameDetails = Number(current.capacity) === input.capacity
        && Number(current.diameter) === input.diameter
        && Number(current.length) === input.length
        && Number(current.radius) === input.radius
        && current.fuel === input.fuel
        && Number(current.opening_stock) === input.opening_stock;
      if (!sameDetails) {
        throw new Error('Nozzles on one tank must use the same capacity, dimensions, fuel, and opening stock.');
      }
    }

    const nozzleExists = await client.query(
      'SELECT 1 FROM master_tanks WHERE nozzle = $1',
      [input.nozzle],
    );
    if (nozzleExists.rowCount) throw new Error(`Nozzle ${input.nozzle} is already registered.`);

    const inserted = await client.query<MasterTank>(
      `INSERT INTO master_tanks
       (tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)
       RETURNING tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock, active`,
      [
        input.tank,
        input.capacity,
        input.diameter,
        input.length,
        input.radius,
        input.nozzle,
        input.fuel,
        input.machine_no,
        input.opening_stock,
      ],
    );
    await client.query(
      `INSERT INTO fuel_master (name, display_order, active)
       SELECT $1, COALESCE(MAX(display_order), -1) + 1, TRUE FROM fuel_master
       ON CONFLICT (name) DO UPDATE SET active = TRUE`,
      [input.fuel],
    );
    await syncActiveMachines(client);
    await client.query('COMMIT');
    return inserted.rows[0];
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
    const result = await client.query(
      'UPDATE master_tanks SET active = $2 WHERE tank = $1 RETURNING id',
      [tankName, active],
    );
    if (!result.rowCount) throw new Error(`Tank not found: ${tankName}`);
    await client.query(`
      UPDATE fuel_master AS fuel
      SET active = EXISTS (
        SELECT 1 FROM master_tanks AS tank
        WHERE tank.fuel = fuel.name AND tank.active = TRUE
      )
    `);
    await syncActiveMachines(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
