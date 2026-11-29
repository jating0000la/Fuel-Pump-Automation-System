import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { AppPage, AuthUser, UserRole } from '@pump/shared';
import { getAuthUserById } from '../models/userModel';

const JWT_SECRET = process.env.JWT_SECRET || 'pump-system-development-secret';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Authentication required' });
    return;
  }

  try {
    const decoded = jwt.verify(header.slice(7), JWT_SECRET) as AuthUser;
    void getAuthUserById(decoded.id)
      .then((user) => {
        if (!user || !user.active) {
          res.status(401).json({ success: false, error: 'Account is inactive or no longer exists' });
          return;
        }
        req.authUser = {
          id: user.id,
          username: user.username,
          name: user.name,
          role: user.role,
          permissions: user.role === 'admin'
            ? ['payments', 'fuel-rates', 'contractors', 'products', 'expenses', 'iocl', 'reports', 'users']
            : user.permissions,
        };
        next();
      })
      .catch(next);
  } catch {
    res.status(401).json({ success: false, error: 'Invalid or expired session' });
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ success: false, error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}

export function authorizePage(page: AppPage) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || (req.authUser.role !== 'admin' && !req.authUser.permissions?.includes(page))) {
      res.status(403).json({ success: false, error: 'You do not have access to this page' });
      return;
    }
    next();
  };
}

export function createAuthToken(user: AuthUser): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: '8h' });
}
