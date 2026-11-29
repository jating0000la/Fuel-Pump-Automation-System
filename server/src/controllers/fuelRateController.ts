import type { Request, Response } from 'express';
import * as fuelRateService from '../services/fuelRateService';
import { sendSuccess, sendError } from '../utils/response';
import type { FuelRateEntry } from '@pump/shared';

export async function getFuelRates(_req: Request, res: Response): Promise<void> {
  try {
    const data = await fuelRateService.getFuelRatesData();
    sendSuccess(res, data);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function setFuelRates(req: Request, res: Response): Promise<void> {
  try {
    const entries: FuelRateEntry[] = req.body.entries;
    if (!Array.isArray(entries) || entries.length === 0) {
      sendError(res, 'entries array is required');
      return;
    }
    const saved = await fuelRateService.setFuelRates(entries);
    sendSuccess(res, { saved });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function getCurrentRate(req: Request, res: Response): Promise<void> {
  try {
    const fuelName = req.params.fuelName;
    const rate = await fuelRateService.getCurrentRateForFuel(fuelName);
    if (rate === null) {
      sendError(res, `No rate found for fuel: ${fuelName}`, 404);
      return;
    }
    sendSuccess(res, { fuelName, rate });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}
