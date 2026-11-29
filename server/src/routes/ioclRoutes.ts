import { getNozzleBatchContext, saveNozzleBatch } from '../services/nozzleBatchService';
import { validateShift } from '../services/reconciliationService';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { correctionContext } from '../utils/audit';
import { correctInventory } from '../services/inventoryCorrectionService';
import { sendSuccess, sendError } from '../utils/response';
import { Router } from 'express';
import {
  getIoclData,
  addFuelIn,
  recordNozzleReading,
  recordDip,
  recordFuelTesting,
  voidEntry,
} from '../controllers/ioclController';
import { authenticate, authorize, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorize('salesman', 'manager', 'admin'), authorizePage('iocl'));

router.get('/', getIoclData);
router.get('/nozzle-batch/context',async(req,res)=>{
  try{validateShift(req.query.date,req.query.shift);sendSuccess(res,await getNozzleBatchContext(req.query.date,req.query.shift as 'Day'|'Night'));}
  catch(error){sendError(res,(error as Error).message);}
});
router.post('/nozzle-batch',async(req:AuthenticatedRequest,res)=>{
  try{sendSuccess(res,await saveNozzleBatch(req.body,req.authUser!),201);}
  catch(error){sendError(res,(error as Error).message);}
});
router.post('/fuel-in', addFuelIn);
router.post('/nozzle-reading', recordNozzleReading);
router.post('/dip', recordDip);
router.post('/testing', recordFuelTesting);
router.post('/void/:kind', authorize('salesman', 'manager', 'admin'), voidEntry);

router.patch('/:kind/:id', async (req, res) => {
  try { await correctInventory(req.params.kind,Number(req.params.id),req.body,correctionContext(req)); sendSuccess(res,{ saved:true }); }
  catch(error) { sendError(res,(error as Error).message); }
});
export default router;
