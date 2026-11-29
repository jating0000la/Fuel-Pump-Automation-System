import type { Request, Response } from 'express';
import * as reportService from '../services/reportService';
import { sendError, sendSuccess } from '../utils/response';

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function getOperationsReport(req: Request, res: Response): Promise<void> {
  const from = req.query.from;
  const to = req.query.to;
  if (!isDate(from) || !isDate(to)) {
    sendError(res, 'Valid from and to dates are required in YYYY-MM-DD format', 400);
    return;
  }
  if (from > to) {
    sendError(res, 'The start date must not be after the end date', 400);
    return;
  }
  try {
    sendSuccess(res, await reportService.getOperationsReport(from, to));
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}
