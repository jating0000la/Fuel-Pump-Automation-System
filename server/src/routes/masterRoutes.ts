import { Router } from 'express';
import { getActiveFuelNames, getActiveMachineNames } from '../models/tankMasterModel';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { getTankMaster, addTankNozzle, setTankActive } from '../controllers/tankMasterController';

const router = Router();
router.use(authenticate);

router.get('/fuels', async (_req, res, next) => {
  try {
    res.json({ success: true, data: { fuels: await getActiveFuelNames() } });
  } catch (error) { next(error); }
});

router.get('/machines', async (_req, res, next) => {
  try {
    res.json({ success: true, data: { machines: await getActiveMachineNames() } });
  } catch (error) { next(error); }
});

router.get('/tanks', getTankMaster);
router.post('/tanks', authorize('admin'), addTankNozzle);
router.patch('/tanks/:tank/active', authorize('admin'), setTankActive);

export default router;
