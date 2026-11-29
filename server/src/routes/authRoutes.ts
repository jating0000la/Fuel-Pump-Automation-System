import { Router } from 'express';
import bcrypt from 'bcryptjs';
import * as userModel from '../models/userModel';
import { authenticate, createAuthToken, type AuthenticatedRequest } from '../middleware/authMiddleware';
import type { AuthUser, LoginRequest, LoginResponse, ApiResponse } from '@pump/shared';

const router = Router();

router.post('/login', async (req, res) => {
  const { username, password } = req.body as LoginRequest;
  if (!username || !password) {
    res.status(400).json({ success: false, error: 'Username and password are required' });
    return;
  }

  const row = await userModel.findUserForLogin(username.trim());
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    res.status(401).json({ success: false, error: 'Invalid username or password' });
    return;
  }

  const user: AuthUser = {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    permissions: row.role === 'admin' ? ['payments', 'fuel-rates', 'contractors', 'products', 'expenses', 'iocl', 'reports', 'users'] : row.permissions,
  };
  const data: LoginResponse = { token: createAuthToken(user), user };
  res.json({ success: true, data } satisfies ApiResponse<LoginResponse>);
});

router.get('/me', authenticate, (req: AuthenticatedRequest, res) => {
  res.json({ success: true, data: req.authUser } satisfies ApiResponse<AuthUser>);
});

router.post('/logout', authenticate, (_req, res) => {
  res.json({ success: true, message: 'Logged out' });
});

export default router;
