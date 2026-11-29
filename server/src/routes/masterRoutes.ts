import { Router } from 'express';
import { pool } from '../config';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { getTankMaster, addTankNozzle, setTankActive } from '../controllers/tankMasterController';

const router = Router();
router.use(authenticate);

router.get('/fuels', async (_req, res) => {
  const result = await pool.query(
    'SELECT DISTINCT fuel AS name FROM master_tanks WHERE active = TRUE ORDER BY name',
  );
  res.json({ success: true, data: { fuels: result.rows.map((row) => row.name) } });
});

router.get('/machines', async (_req, res) => {
  const result = await pool.query(
    'SELECT machine_name FROM machines ORDER BY machine_name',
  );
  res.json({ success: true, data: { machines: result.rows.map((row) => row.machine_name) } });
});

router.get('/tanks', getTankMaster);
router.post('/tanks', authorize('admin'), addTankNozzle);
router.patch('/tanks/:tank/active', authorize('admin'), setTankActive);

export default router;
