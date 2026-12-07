import { pool } from '../src/config';
import { tankMappingSelect, usesSeparateNozzles } from '../src/database/tankMasterSchema';

// Explicitly read-only: safe to run after a code revert without replaying migrations/seeds.
async function main(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const columns = (await client.query<{ column_name: string }>(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'master_tanks'
    `)).rows.map(row => row.column_name);
    const separateNozzles = await usesSeparateNozzles(client);
    const missingColumns = ['id', 'tank', 'capacity', 'diameter', 'length', 'radius', 'fuel',
      'opening_stock', 'active', ...(!separateNozzles ? ['nozzle', 'machine_no'] : [])].filter(column => !columns.includes(column));
    if (missingColumns.length) throw new Error(`Tank Master schema is missing: ${missingColumns.join(', ')}. Back up the database before migrating.`);
    const mappingSource = `(${await tankMappingSelect(client)})`;
    const tanksWithoutNozzles = separateNozzles ? (await client.query(`SELECT t.id,t.tank FROM master_tanks t
      WHERE NOT EXISTS (SELECT 1 FROM master_nozzles n WHERE n.tank_id=t.id)`)).rows : [];
    const orphanNozzles = separateNozzles ? (await client.query(`SELECT n.id,n.nozzle FROM master_nozzles n
      WHERE NOT EXISTS (SELECT 1 FROM master_tanks t WHERE t.id=n.tank_id)`)).rows : [];

    const summary = (await client.query(`
      SELECT COUNT(DISTINCT tank)::int AS tanks, COUNT(*)::int AS nozzles,
        COUNT(*) FILTER (WHERE active)::int AS active_nozzles,
        COUNT(DISTINCT fuel) FILTER (WHERE active)::int AS active_fuels,
        COUNT(DISTINCT machine_no) FILTER (WHERE active)::int AS active_machines
      FROM ${mappingSource} mapping
    `)).rows[0];
    const conflictingTanks = (await client.query(`
      SELECT tank FROM master_tanks GROUP BY tank
      HAVING COUNT(DISTINCT (capacity, diameter, length, radius, fuel, opening_stock, active)) > 1
    `)).rows;
    const invalidMappings = (await client.query(`
      SELECT id, tank, nozzle FROM ${mappingSource} mapping WHERE
        NULLIF(BTRIM(tank), '') IS NULL OR NULLIF(BTRIM(fuel), '') IS NULL
        OR NULLIF(BTRIM(nozzle), '') IS NULL OR NULLIF(BTRIM(machine_no), '') IS NULL
        OR capacity IS NULL OR capacity <= 0 OR opening_stock IS NULL
        OR opening_stock < 0 OR opening_stock > capacity OR active IS NULL
        OR diameter IS NULL OR length IS NULL OR radius IS NULL
        OR diameter < 0 OR length < 0 OR radius < 0
        OR ((diameter > 0 OR length > 0 OR radius > 0)
          AND (diameter <= 0 OR length <= 0 OR radius <= 0 OR ABS(diameter - radius * 2) > 0.01))
    `)).rows;
    const duplicateNozzles = (await client.query(`
      SELECT nozzle, COUNT(*)::int AS copies FROM ${mappingSource} mapping GROUP BY nozzle HAVING COUNT(*) > 1
    `)).rows;
    const fuelCatalogDrift = (await client.query(`
      WITH mapped AS (SELECT fuel AS name, BOOL_OR(active) AS active FROM ${mappingSource} mapping GROUP BY fuel)
      SELECT COALESCE(f.name, m.name) AS name, f.active AS catalog_active, COALESCE(m.active, FALSE) AS mapped_active
      FROM fuel_master f FULL JOIN mapped m ON m.name = f.name
      WHERE f.active IS DISTINCT FROM COALESCE(m.active, FALSE) ORDER BY name
    `)).rows;
    const missingMachines = (await client.query(`
      SELECT DISTINCT 'Machine ' || BTRIM(t.machine_no) AS name FROM ${mappingSource} t
      WHERE t.active AND NULLIF(BTRIM(t.machine_no), '') IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM machines m WHERE m.machine_name = 'Machine ' || BTRIM(t.machine_no))
    `)).rows;
    const historicalMappingIssues = (await client.query(`
      WITH entries AS (
        SELECT 'fuel_in' AS source, id, tank, fuel, nozzle FROM fuel_in
        UNION ALL SELECT 'nozzle_readings', id, tank, fuel, nozzle FROM nozzle_readings
        UNION ALL SELECT 'fuel_testing', id, tank, fuel, nozzle FROM fuel_testing
        UNION ALL SELECT 'dip_records', id, tank, fuel, NULL::varchar FROM dip_records
      )
      SELECT e.source, e.id, e.tank, e.fuel, e.nozzle FROM entries e
      WHERE NOT EXISTS (SELECT 1 FROM ${mappingSource} t WHERE t.tank = e.tank AND t.fuel = e.fuel
        AND (NULLIF(e.nozzle, '') IS NULL OR t.nozzle = e.nozzle))
      ORDER BY e.source, e.id
    `)).rows;
    await client.query('COMMIT');
    const needsReview = conflictingTanks.length + invalidMappings.length + duplicateNozzles.length + historicalMappingIssues.length
      + tanksWithoutNozzles.length + orphanNozzles.length > 0;
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), readOnly: true,
      database: pool.options.database, host: pool.options.host, port: pool.options.port,
      layout: separateNozzles ? 'separate tank and nozzle tables' : 'legacy combined table',
      summary, conflictingTanks, invalidMappings, duplicateNozzles, historicalMappingIssues, tanksWithoutNozzles, orphanNozzles,
      fuelCatalogDrift, missingMachines, needsReview,
      interpretation: 'Entry options come from active master_tanks. Migrations reconcile fuel status and add missing catalog rows without deleting mappings or rewriting saved dip values. Historical mapping issues require review against a backup; this audit never changes data.',
    }, null, 2));
    if (needsReview) process.exitCode = 1;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

main().catch(error => { console.error((error as Error).message); process.exitCode = 1; }).finally(() => pool.end());
