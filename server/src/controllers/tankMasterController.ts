import type { Request, Response } from 'express';
import * as tankMasterService from '../services/tankMasterService';
import { sendError, sendSuccess } from '../utils/response';

export async function getTankMaster(req: Request, res: Response): Promise<void> {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const tanks = await tankMasterService.getTankMaster(includeInactive);
    sendSuccess(res, { tanks });
  } catch (error) {
    sendError(res, (error as Error).message);
  }
}

export async function addTankNozzle(req: Request, res: Response): Promise<void> {
  try {
    const tanks = await tankMasterService.addTankNozzle(req.body);
    sendSuccess(res, { tanks }, 201);
  } catch (error) {
    sendError(res, (error as Error).message);
  }
}

export async function setTankActive(req: Request, res: Response): Promise<void> {
  try {
    const active = req.body.active;
    if (typeof active !== 'boolean') {
      sendError(res, 'The active field must be true or false.');
      return;
    }
    await tankMasterService.setTankActive(req.params.tank, active);
    sendSuccess(res, { saved: true });
  } catch (error) {
    sendError(res, (error as Error).message);
  }
}
