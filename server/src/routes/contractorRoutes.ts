import { correctRecord } from '../utils/corrections';
import { Router } from 'express';
import {
  getContractors,
  createContractor,
  addVehicle,
  recordPayment,
  issueDriverCredit,
  recordLedgerEntry,
  getLedger,
} from '../controllers/contractorController';
import { authenticate, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorizePage('contractors'));

router.get('/', getContractors);
router.post('/', createContractor);
router.post('/vehicles', addVehicle);
router.post('/payments', recordPayment);
router.post('/driver-credits', issueDriverCredit);
router.get('/ledger', getLedger);
router.post('/ledger', recordLedgerEntry);

router.patch('/:id', correctRecord('contractors'));
router.patch('/vehicles/:id', correctRecord('vehicles'));
router.patch('/payments/:id', correctRecord('contractor-payments'));
router.patch('/ledger/:id', correctRecord('ledger'));

export default router;
