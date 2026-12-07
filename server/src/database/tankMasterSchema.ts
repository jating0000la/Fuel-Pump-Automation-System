import type { PoolClient } from 'pg';

export async function usesSeparateNozzles(client: PoolClient): Promise<boolean> {
  const result = await client.query<{ legacy: boolean }>(`
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'master_tanks' AND column_name = 'nozzle') AS legacy
  `);
  return !result.rows[0].legacy;
}

// Read both layouts without moving, deleting or rewriting existing tank/nozzle rows.
export async function tankMappingSelect(client: PoolClient): Promise<string> {
  if (await usesSeparateNozzles(client)) {
    return `SELECT n.id, t.id AS tank_id, t.tank, t.capacity, t.diameter, t.length, t.radius,
      n.nozzle, t.fuel, n.machine_no, t.opening_stock, (t.active AND n.active) AS active
      FROM master_tanks t JOIN master_nozzles n ON n.tank_id = t.id`;
  }
  return `SELECT id, id AS tank_id, tank, capacity, diameter, length, radius,
    nozzle, fuel, machine_no, opening_stock, active FROM master_tanks`;
}

export async function ensureTankMappingView(client: PoolClient): Promise<void> {
  if (await usesSeparateNozzles(client)) {
    // Operational reading history identifies a nozzle by its globally unique name.
    const duplicates = await client.query('SELECT nozzle FROM master_nozzles GROUP BY nozzle HAVING COUNT(*) > 1');
    if (duplicates.rowCount) throw new Error('Duplicate nozzle names in master_nozzles require review before startup. No tank data was changed.');
    await client.query('CREATE UNIQUE INDEX IF NOT EXISTS master_nozzles_nozzle_unique ON master_nozzles(nozzle)');
  }
  await client.query(`CREATE OR REPLACE VIEW tank_nozzle_master AS ${await tankMappingSelect(client)}`);
}
