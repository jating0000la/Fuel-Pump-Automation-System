import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import * as userService from '../services/userService';
import { sendError, sendSuccess } from '../utils/response';

export async function listUsers(_req: Request, res: Response): Promise<void> {
  try {
    sendSuccess(res, { users: await userService.listUsers() });
  } catch (error) {
    sendError(res, (error as Error).message);
  }
}

export async function createUser(req: Request, res: Response): Promise<void> {
  try {
    const user = await userService.createUser(req.body);
    sendSuccess(res, { user }, 201);
  } catch (error) {
    sendError(res, (error as Error).message, 400);
  }
}

export async function updateUser(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = await userService.updateUser(Number(req.params.id), req.body, req.authUser!);
    sendSuccess(res, { user });
  } catch (error) {
    sendError(res, (error as Error).message, 400);
  }
}
