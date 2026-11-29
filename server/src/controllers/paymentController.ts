import type { Request, Response } from 'express';
import * as paymentService from '../services/paymentService';
import { sendSuccess, sendError } from '../utils/response';
import type { PaymentCollectorEntry } from '@pump/shared';

export async function getMachines(_req: Request, res: Response): Promise<void> {
  try {
    const machines = await paymentService.getMachines();
    sendSuccess(res, { machines });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function savePayments(req: Request, res: Response): Promise<void> {
  try {
    const entries: PaymentCollectorEntry[] = req.body.entries;
    if (!Array.isArray(entries) || entries.length === 0) {
      sendError(res, 'entries array is required');
      return;
    }
    const saved = await paymentService.savePayments(entries);
    sendSuccess(res, { saved });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}
