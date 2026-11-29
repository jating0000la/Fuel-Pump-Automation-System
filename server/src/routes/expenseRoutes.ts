import { correctRecord } from '../utils/corrections';
import * as records from '../models/expenseModel';
import { sendSuccess, sendError } from '../utils/response';
import { Router } from 'express';
import { saveExpense } from '../controllers/expenseController';
import { authenticate, authorize, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorize('salesman', 'manager', 'admin'), authorizePage('expenses'));

router.get('/', async (_req, res) => {
  try { sendSuccess(res, { expenses: await records.getRecentExpenses() }); }
  catch (error) { sendError(res, (error as Error).message); }
});

router.post('/', saveExpense);

router.patch('/:id', correctRecord('expenses'));

export default router;
