import { pool } from '../config';
import type { Product, SalesEntry, SalesEntryInput } from '@pump/shared';

export async function getProducts(): Promise<Product[]> {
  const result = await pool.query<Product>('SELECT * FROM products ORDER BY name');
  return result.rows;
}

export async function insertSalesEntry(entry: SalesEntryInput): Promise<SalesEntry> {
  const result = await pool.query<SalesEntry>(
    `INSERT INTO sales_entries (shift_date, shift_name, product_name, pack_size, quantity, amount, mode)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [entry.shift_date, entry.shift_name, entry.product_name, entry.pack_size, entry.qty, entry.amount, entry.mode],
  );
  return result.rows[0];
}

export async function getRecentSales(): Promise<SalesEntry[]> {
  const result = await pool.query<SalesEntry>(
    'SELECT * FROM sales_entries ORDER BY created_at DESC, id DESC',
  );
  return result.rows;
}
