import * as expenseModel from '../models/expenseModel';
import type { ExpenseInput } from '@pump/shared';
import { getCurrentShiftContext } from '../utils/date';

export async function saveExpense(input: ExpenseInput): Promise<void> {
  if (!input.category || !input.description || !Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Category, description, and positive amount are required');
  }
  const shift = getCurrentShiftContext();
  await expenseModel.insertExpense({ ...input, shift_date: shift.shiftDate, shift_name: shift.shiftName });
}
