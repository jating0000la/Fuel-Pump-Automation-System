import { pool } from '../config';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import { syncActiveMachines } from '../models/tankMasterModel';

interface MasterRow {
  tank: string;
  capacity: number;
  diameter: number;
  length: number;
  radius: number;
  nozzle: string;
  fuel: string;
  machineNo: string;
  openingStock: number;
}

function readMasterCsv(): MasterRow[] {
  const csvPath = process.env.MASTER_CSV_PATH
    || 'D:\\PUMP SYSTEM\\DME63 Master - Master.csv';
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Master CSV not found: ${csvPath}`);
  }
  const lines = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const headers = lines.shift()?.split(',').map((value) => value.trim()) ?? [];
  return lines.map((line) => {
    const values = line.split(',').map((value) => value.trim());
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
    const diameter = Number(row.Diameter || 0);
    const parsedRadius = Number(row.Radius || 0);
    return {
      tank: row.Tank,
      capacity: Number(row.Capacity || 0),
      diameter,
      length: Number(row.Length || 0),
      radius: parsedRadius || diameter / 2,
      nozzle: row.Nozzle,
      fuel: row.Fuel,
      machineNo: row['Machine no'],
      openingStock: Number(row.OpeningStock || 0),
    };
  }).filter((row) => row.tank && row.nozzle && row.fuel);
}

export function getMasterRows(): MasterRow[] {
  return readMasterCsv();
}

export const FUEL_NAMES = [...new Set(getMasterRows().map((row) => row.fuel))];

// Default products
const PRODUCTS = [
  { name: 'Speed Petrol', pack_size: '1 Litre' },
  { name: 'Power Diesel', pack_size: '1 Litre' },
  { name: 'Engine Oil', pack_size: '500 ml' },
  { name: 'Engine Oil', pack_size: '1 Litre' },
  { name: 'Coolant', pack_size: '1 Litre' },
  { name: 'Brake Fluid', pack_size: '500 ml' },
];


export async function runSeed(): Promise<void> {
  const client = await pool.connect();
  try {
    const defaultUsers = [
      { username: 'salesman', name: 'Sales User', password: 'sales123', role: 'salesman' },
      { username: 'manager', name: 'Manager User', password: 'manager123', role: 'manager' },
      { username: 'admin', name: 'Administrator', password: 'admin123', role: 'admin' },
    ];

    for (const user of defaultUsers) {
      const passwordHash = await bcrypt.hash(user.password, 10);
      await client.query(
        `INSERT INTO app_users (username, name, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO NOTHING`,
        [user.username, user.name, passwordHash, user.role],
      );
    }

    const masterRows = getMasterRows();

    for (const [index, fuelName] of FUEL_NAMES.entries()) {
      await client.query(
        `INSERT INTO fuel_master (name, display_order, active)
         VALUES ($1,$2,TRUE)
         ON CONFLICT (name) DO UPDATE SET display_order = EXCLUDED.display_order`,
        [fuelName, index],
      );
    }

    // Seed products (only if empty)
    const productCount = await client.query('SELECT COUNT(*) FROM products');
    if (parseInt(productCount.rows[0].count, 10) === 0) {
      for (const [index, p] of PRODUCTS.entries()) {
        await client.query('INSERT INTO products (name, pack_size, sku_code) VALUES ($1, $2, $3)', [p.name, p.pack_size, `SKU-${index + 1}`]);
      }
      console.log('[seed] Products seeded');
    }

    // Sync all tanks and nozzles from the CSV master
    for (const row of masterRows) {
      await client.query(
        `INSERT INTO master_tanks
         (tank, capacity, diameter, length, radius, nozzle, fuel, machine_no, opening_stock)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (nozzle) DO UPDATE SET
           tank = EXCLUDED.tank,
           capacity = EXCLUDED.capacity,
           diameter = EXCLUDED.diameter,
           length = EXCLUDED.length,
           radius = EXCLUDED.radius,
           fuel = EXCLUDED.fuel,
           machine_no = EXCLUDED.machine_no,
           opening_stock = EXCLUDED.opening_stock`,
        [
          row.tank,
          row.capacity,
          row.diameter,
          row.length,
          row.radius,
          row.nozzle,
          row.fuel,
          row.machineNo,
          row.openingStock,
        ],
      );
    }
    await client.query(`
      UPDATE fuel_master AS fuel
      SET active = EXISTS (
        SELECT 1 FROM master_tanks AS tank
        WHERE tank.fuel = fuel.name AND tank.active = TRUE
      )
    `);
    await syncActiveMachines(client);
    const machineCount = await client.query(
      'SELECT COUNT(DISTINCT machine_no)::int AS count FROM master_tanks WHERE active = TRUE AND NULLIF(BTRIM(machine_no), \'\') IS NOT NULL',
    );
    console.log(`[seed] Synced ${machineCount.rows[0].count} active machines`);
    console.log(`[seed] Synced ${masterRows.length} master tank/nozzle rows`);
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => {
      console.log('[seed] Seeding complete');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seed] Seeding failed:', err);
      process.exit(1);
    });
}
