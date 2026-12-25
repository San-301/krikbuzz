import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  status: number;
  code?: string;
  extra?: Record<string, unknown>;

  constructor(status: number, message: string, code?: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/** Express 4 does not catch rejected promises. This wrapper forwards them. */
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code, ...(err.extra || {}) });
    return;
  }

  // express.json() body parser errors
  if (typeof err === 'object' && err !== null && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body', code: 'INVALID_JSON' });
    return;
  }

  if (typeof err === 'object' && err !== null && 'name' in err && (err as { name?: string }).name === 'ZodError') {
    res.status(400).json({ error: 'Invalid request body', code: 'VALIDATION_ERROR' });
    return;
  }

  // SQLite unique constraint (e.g. a racing double prediction or signup).
  if (typeof err === 'object' && err !== null && 'code' in err && String((err as { code?: string }).code).startsWith('ERR_SQLITE_CONSTRAINT')) {
    res.status(409).json({ error: 'This record already exists', code: 'CONFLICT' });
    return;
  }

  console.error('[krikbuzz] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
}
