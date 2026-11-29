import { Router } from 'express';
import { createUser, listUsers, updateUser } from '../controllers/userController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();
router.use(authenticate, authorize('admin'));
router.get('/', listUsers);
router.post('/', createUser);
router.patch('/:id', updateUser);

export default router;
