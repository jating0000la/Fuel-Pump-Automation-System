import type { Request, Response } from 'express';
import * as productService from '../services/productService';
import { sendSuccess, sendError } from '../utils/response';

export async function getProducts(_req: Request, res: Response): Promise<void> {
  try {
    const products = await productService.getProducts();
    sendSuccess(res, { products });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function getSalesEntries(_req: Request, res: Response): Promise<void> {
  try {
    const entries = await productService.getRecentSales();
    sendSuccess(res, { entries });
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}

export async function saveSalesEntry(req: Request, res: Response): Promise<void> {
  try {
    await productService.saveSalesEntry(req.body);
    sendSuccess(res, { saved: true }, 201);
  } catch (err) {
    sendError(res, (err as Error).message);
  }
}
