import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

const VALID_REQUEST_ID_REGEX = /^[A-Za-z0-9\-_]{1,64}$/;

export function resolveRequestId(headerValue: unknown): string {
  if (typeof headerValue === 'string') {
    const trimmed = headerValue.trim();
    if (VALID_REQUEST_ID_REGEX.test(trimmed)) {
      return trimmed;
    }
  }
  return crypto.randomUUID();
}

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const requestId = resolveRequestId(req.headers['x-request-id']);
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_ACCESS_LOGS !== 'true') {
      return;
    }

    // Avoid duplicate error logging when errorHandler already logged this request's error
    if (res.locals.errorLogged) {
      return;
    }

    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const meta = {
      requestId,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      ip: req.ip,
    };

    if (res.statusCode >= 500) {
      logger.error('HTTP request failed', meta);
    } else if (res.statusCode >= 400) {
      logger.warn('HTTP request client error', meta);
    } else {
      logger.info('HTTP request completed', meta);
    }
  });

  next();
};
