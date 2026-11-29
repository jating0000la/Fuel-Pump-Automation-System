import type { Response } from 'express';
import type { ApiResponse } from '@pump/shared';

export function sendSuccess<T>(res: Response, data: T, status = 200): Response {
  const body: ApiResponse<T> = { success: true, data };
  return res.status(status).json(body);
}

export function sendError(res: Response, error: string, status = 400): Response {
  const body: ApiResponse = { success: false, error };
  return res.status(status).json(body);
}

export function sendMessage(res: Response, message: string, status = 200): Response {
  const body: ApiResponse = { success: true, message };
  return res.status(status).json(body);
}
