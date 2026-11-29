import { correctRecord } from '../utils/corrections';
import * as records from '../models/paymentModel';
import { sendSuccess, sendError } from '../utils/response';
import { Router } from 'express';
import { getMachines, savePayments } from '../controllers/paymentController';
import { authenticate, authorize, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorize('salesman', 'manager', 'admin'), authorizePage('payments'));

router.get('/machines', getMachines);
router.get('/', async (_req, res) => {
  try { sendSuccess(res, { entries: await records.getRecentPayments() }); }
  catch (error) { sendError(res, (error as Error).message); }
});

router.post('/', savePayments);

router.patch('/:id', correctRecord('payments'));

export default router;
