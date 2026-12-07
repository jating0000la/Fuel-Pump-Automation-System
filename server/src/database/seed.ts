import { pool } from '../config';
import bcrypt from 'bcryptjs';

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

    // Seed products (only if empty)
    const productCount = await client.query('SELECT COUNT(*) FROM products');
    if (parseInt(productCount.rows[0].count, 10) === 0) {
      for (const [index, p] of PRODUCTS.entries()) {
        await client.query('INSERT INTO products (name, pack_size, sku_code) VALUES ($1, $2, $3)', [p.name, p.pack_size, `SKU-${index + 1}`]);
      }
      console.log('[seed] Products seeded');
    }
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
