import type { Request, Response } from 'express';
import * as contractorService from '../services/contractorService';
import { sendSuccess, sendError } from '../utils/response';

export async function getContractors(_req: Request, res: Response): Promise<void> {
  try {
    const data = await contractorService.getContractorsData();
    sendSuccess(res, data);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function createContractor(req: Request, res: Response): Promise<void> {
  try {
    const id = await contractorService.createContractor(req.body);
    sendSuccess(res, { id }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function addVehicle(req: Request, res: Response): Promise<void> {
  try {
    await contractorService.addVehicle(req.body);
    sendSuccess(res, { saved: true });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function recordPayment(req: Request, res: Response): Promise<void> {
  try {
    await contractorService.recordPayment(req.body);
    sendSuccess(res, { saved: true });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function issueDriverCredit(req: Request, res: Response): Promise<void> {
  try {
    await contractorService.issueDriverCredit(req.body);
    sendSuccess(res, { saved: true });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function recordLedgerEntry(req: Request, res: Response): Promise<void> {
  try {
    const entry = await contractorService.recordLedgerEntry(req.body);
    sendSuccess(res, entry, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function getLedger(req: Request, res: Response): Promise<void> {
  try {
    const contractorId = typeof req.query.contractorId === 'string' ? req.query.contractorId : undefined;
    const data = await contractorService.getContractorLedger(contractorId);
    sendSuccess(res, data);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}
