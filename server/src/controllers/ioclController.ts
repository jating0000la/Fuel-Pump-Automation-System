import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { correctionContext } from '../utils/audit';
import type { Request, Response } from 'express';
import * as ioclService from '../services/ioclService';
import { sendSuccess, sendError } from '../utils/response';

export async function getIoclData(_req: Request, res: Response): Promise<void> {
  try {
    const data = await ioclService.getIoclData();
    sendSuccess(res, data);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function addFuelIn(req: Request, res: Response): Promise<void> {
  try {
    await ioclService.addFuelIn(req.body);
    sendSuccess(res, { saved: true }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function recordNozzleReading(req: Request, res: Response): Promise<void> {
  try {
    await ioclService.recordNozzleReading(req.body, (req as AuthenticatedRequest).authUser!);
    sendSuccess(res, { saved: true }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function recordDip(req: Request, res: Response): Promise<void> {
  try {
    const liters = await ioclService.recordDip(req.body);
    sendSuccess(res, { saved: true, liters }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function recordFuelTesting(req: Request, res: Response): Promise<void> {
  try {
    await ioclService.recordFuelTesting(req.body);
    sendSuccess(res, { saved: true }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function voidEntry(req: Request, res: Response): Promise<void> {
  try {
    const { kind } = req.params;
    const { id } = req.body;
    await ioclService.voidEntry(kind, id, correctionContext(req));
    sendSuccess(res, { voided: true });
  } catch (err) {
    sendError(res, (err as Error).message, 400);
  }
}
