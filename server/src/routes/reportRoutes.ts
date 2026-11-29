import * as reconciliation from '../services/reconciliationService';
import { sendSuccess, sendError } from '../utils/response';
import { authorize, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { Router } from 'express';
import { getOperationsReport } from '../controllers/reportController';
import { authenticate, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorizePage('reports'));
router.get('/operations', getOperationsReport);

router.get('/reconciliation', async(req,res)=>{
  try { reconciliation.validateShift(req.query.date,req.query.shift); sendSuccess(res,await reconciliation.getReconciliation(req.query.date,req.query.shift as 'Day'|'Night')); }
  catch(error){sendError(res,(error as Error).message);}
});
router.post('/reconciliation/close',authorize('manager','admin'),async(req:AuthenticatedRequest,res)=>{
  try {sendSuccess(res,await reconciliation.closeShift(req.body,req.authUser!));}
  catch(error){sendError(res,(error as Error).message);}
});
export default router;
