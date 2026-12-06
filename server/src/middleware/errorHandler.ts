import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, sendError } from '../utils/response.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    sendError(res, err.message, err.code, err.statusCode, err.details);
    return;
  }

  if (err instanceof ZodError) {
    sendError(
      res,
      'Validation failed',
      'VALIDATION_ERROR',
      400,
      err.errors.map((e) => ({ path: e.path.join('.'), message: e.message }))
    );
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 'Invalid JSON payload', 'INVALID_JSON', 400);
    return;
  }

  console.error('[StateSync Error]', err);
  sendError(res, 'An unexpected server error occurred', 'INTERNAL_ERROR', 500);
}
