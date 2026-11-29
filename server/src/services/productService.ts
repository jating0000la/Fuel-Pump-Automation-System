import { recordAudit, type AuditContext } from '../utils/audit';
import { pool } from '../config';
import * as productModel from '../models/productModel';
import type { Product } from '@pump/shared';
import { getCurrentShiftContext } from '../utils/date';

export const getProducts = productModel.getProducts;
export const getRecentSales = productModel.getRecentSales;

export async function saveProduct(input: Partial<Product>, id?: number, context?: AuditContext): Promise<Product> {
  if (id !== undefined && (!Number.isInteger(id) || id <= 0)) throw new Error("Valid product ID required");
  if (!input.name?.trim() || !input.sku_code?.trim() || !Number.isFinite(input.quantity) || input.quantity! < 0 || !Number.isFinite(input.rate) || input.rate! <= 0) {
    throw new Error('SKU code, item name, non-negative quantity, and positive rate are required');
  }
  const values = [input.sku_code.trim().toUpperCase(), input.name.trim(), input.quantity, input.rate];
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const before=id ? (await client.query('SELECT * FROM products WHERE id=$1 FOR UPDATE',[id])).rows[0] : null;
    if(id && (!before || !context)) throw new Error(!before ? 'Product not found' : 'Correction reason required');
    const result = id
      ? await client.query<Product>('UPDATE products SET sku_code=$1,name=$2,quantity=$3,rate=$4 WHERE id=$5 RETURNING *',[...values,id])
      : await client.query<Product>("INSERT INTO products(sku_code,name,quantity,rate,pack_size) VALUES ($1,$2,$3,$4,'') RETURNING *",values);
    if(id) await recordAudit(client,'products',id,before,result.rows[0],context!);
    await client.query('COMMIT');
    return result.rows[0];
  } catch(error) { await client.query('ROLLBACK'); if((error as {code?:string}).code==='23505') throw new Error('SKU code is already in use. Enter a unique SKU code.'); throw error; }
  finally {client.release();}
}

export async function saveSalesEntry(input: { product_id: number; quantity: number; mode: string }, id?: number, context?: AuditContext): Promise<void> {
  if (id !== undefined && (!Number.isInteger(id) || id <= 0)) throw new Error("Valid sale ID required");
  if (!Number.isInteger(input.product_id) || !Number.isFinite(input.quantity) || input.quantity <= 0) throw new Error('Choose a product and positive quantity');
  if (!['cash','upi','fleet_card','bank_card','bank_transfer','others'].includes(input.mode)) throw new Error('Choose a valid payment mode');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = id ? (await client.query('SELECT * FROM sales_entries WHERE id=$1 FOR UPDATE', [id])).rows[0] : null;
    if (id && !previous) throw new Error('Sale not found');
    if (id && !context) throw new Error('Correction reason required');
    // Lock product rows in stable order to prevent concurrent overselling.
    await client.query('SELECT id FROM products WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [[input.product_id, previous?.product_id].filter(Boolean)]);
    const stockBefore = id ? (await client.query('SELECT * FROM products WHERE id=ANY($1::int[])',[[input.product_id,previous?.product_id].filter(Boolean)])).rows : [];
    if (previous?.product_id) await client.query('UPDATE products SET quantity=quantity+$1 WHERE id=$2', [previous.quantity, previous.product_id]);
    const product = (await client.query<Product>('SELECT * FROM products WHERE id=$1', [input.product_id])).rows[0];
    if (!product) throw new Error('Product not found');
    if (Number(product.rate) <= 0) throw new Error('Set a rate for this product first');
    if (input.quantity > product.quantity) throw new Error(`Only ${product.quantity} units available`);
    const sameHistoricalItem = previous && (previous.product_id === product.id || (
      !previous.product_id && previous.product_name === product.name && previous.pack_size === product.pack_size
    ));
    const unitRate = sameHistoricalItem ? Number(previous.unit_rate ?? previous.amount / previous.quantity) : product.rate;
    const amount = Math.round(input.quantity * unitRate * 100) / 100;
    if (id) {
      await client.query('UPDATE sales_entries SET product_id=$1, product_name=$2, pack_size=$3, quantity=$4, amount=$5, mode=$6, unit_rate=$7 WHERE id=$8',
        [product.id,product.name,product.pack_size,input.quantity,amount,input.mode,unitRate,id]);
    } else {
      const shift = getCurrentShiftContext();
      await client.query('INSERT INTO sales_entries (product_id,product_name,pack_size,quantity,amount,mode,shift_date,shift_name,unit_rate) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [product.id,product.name,product.pack_size,input.quantity,amount,input.mode,shift.shiftDate,shift.shiftName,unitRate]);
    }
    await client.query('UPDATE products SET quantity=quantity-$1 WHERE id=$2', [input.quantity, product.id]);
    if(id) {
      const updated=(await client.query('SELECT * FROM sales_entries WHERE id=$1',[id])).rows[0];
      await recordAudit(client,'sales_entries',id,previous,updated,context!);
      for (const row of stockBefore) {
        const after=(await client.query('SELECT * FROM products WHERE id=$1',[row.id])).rows[0];
        await recordAudit(client,'products',row.id,row,after,context!);
      }
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
