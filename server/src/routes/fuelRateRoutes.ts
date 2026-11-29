import { correctRecord } from '../utils/corrections';
import { Router } from 'express';
import { getFuelRates, setFuelRates, getCurrentRate } from '../controllers/fuelRateController';
import { authenticate, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorizePage('fuel-rates'));

router.get('/', getFuelRates);
router.post('/', setFuelRates);
router.get('/current/:fuelName', getCurrentRate);

router.patch('/:id', correctRecord('rates'));

export default router;
