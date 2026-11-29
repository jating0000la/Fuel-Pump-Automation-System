import { correctionContext } from '../utils/audit';
import * as service from '../services/productService';
import { sendSuccess, sendError } from '../utils/response';
import { Router } from 'express';
import { getProducts, getSalesEntries, saveSalesEntry } from '../controllers/productController';
import { authenticate, authorize, authorizePage } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorize('salesman', 'manager', 'admin'), authorizePage('products'));

router.get('/', getProducts);
router.get('/entries', getSalesEntries);
router.post('/entries', saveSalesEntry);

router.post('/', async (req, res) => {
  try { sendSuccess(res, { product: await service.saveProduct(req.body) }, 201); }
  catch (error) { sendError(res, (error as Error).message); }
});
router.patch('/:id', async (req, res) => {
  try { sendSuccess(res, { product: await service.saveProduct(req.body, Number(req.params.id), correctionContext(req)) }); }
  catch (error) { sendError(res, (error as Error).message); }
});
router.patch('/entries/:id', async (req, res) => {
  try { await service.saveSalesEntry(req.body, Number(req.params.id), correctionContext(req)); sendSuccess(res, { saved: true }); }
  catch (error) { sendError(res, (error as Error).message); }
});
export default router;
