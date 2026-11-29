import { pool } from '../config';
import type { Expense, ExpenseInput } from '@pump/shared';

export async function insertExpense(entry: ExpenseInput): Promise<Expense> {
  const result = await pool.query<Expense>(
    `INSERT INTO expenses (shift_date, shift_name, category, description, amount, payment_mode, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [entry.shift_date, entry.shift_name, entry.category, entry.description, entry.amount, entry.payment_mode, entry.notes],
  );
  return result.rows[0];
}

export async function getRecentExpenses(): Promise<Expense[]> {
  const result = await pool.query<Expense>(
    'SELECT * FROM expenses ORDER BY created_at DESC, id DESC',
  );
  return result.rows;
}
