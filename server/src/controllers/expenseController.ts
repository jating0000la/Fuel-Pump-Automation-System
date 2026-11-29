import type { Request, Response } from 'express';
import * as expenseService from '../services/expenseService';
import { sendSuccess, sendError } from '../utils/response';

export async function saveExpense(req: Request, res: Response): Promise<void> {
  try {
    await expenseService.saveExpense(req.body);
    sendSuccess(res, { saved: true }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}
