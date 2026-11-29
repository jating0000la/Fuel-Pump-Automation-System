import { Router } from 'express';
import { authenticate } from '../middleware/authMiddleware';
import { getCurrentShiftContext } from '../utils/date';
import { sendSuccess } from '../utils/response';

const router = Router();

router.get('/current', authenticate, (_req, res) => {
  sendSuccess(res, getCurrentShiftContext());
});

export default router;
