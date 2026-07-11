import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { CsvParseError } from '../services/csvParser.service';
import { logger } from '../utils/logger';

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    // Most likely a failure mid-SSE-stream: we can't send a fresh JSON
    // response once headers/body bytes are already flushed to the client.
    logger.error('Error occurred after response headers were sent', {
      path: req.path,
      error: err instanceof Error ? err.message : String(err),
    });
    res.end();
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof CsvParseError) {
    res.status(400).json({ error: err.message });
    return;
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `File is too large (max ${(process.env.MAX_UPLOAD_MB ?? '5')}MB).`
        : err.message;
    res.status(400).json({ error: message });
    return;
  }

  if (err instanceof Error && /unsupported file type/i.test(err.message)) {
    res.status(400).json({ error: err.message });
    return;
  }

  logger.error('Unhandled error', {
    path: req.path,
    error: err instanceof Error ? (err.stack ?? err.message) : String(err),
  });
  res.status(500).json({ error: 'Internal server error.' });
}
