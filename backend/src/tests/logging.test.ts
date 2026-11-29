import { describe, it, expect, vi, afterEach } from 'vitest';
import express, { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { logger, redactSensitiveData, buildLogEntry } from '../utils/logger';
import { requestLogger, resolveRequestId } from '../middleware/requestLogger';
import { errorHandler } from '../middleware/errorHandler';
import { AppError } from '../types';

describe('Phase 9G.4: Structured Production Logging & Redaction', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAccessLogs = process.env.ENABLE_TEST_ACCESS_LOGS;

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.NODE_ENV = originalNodeEnv;
    if (originalAccessLogs === undefined) {
      delete process.env.ENABLE_TEST_ACCESS_LOGS;
    } else {
      process.env.ENABLE_TEST_ACCESS_LOGS = originalAccessLogs;
    }
  });

  describe('1. Structured Log Format & Levels', () => {
    it('emits JSON structured logs with timestamp, level, message, and requestId in production', () => {
      process.env.NODE_ENV = 'production';

      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      logger.info('Server started', { requestId: 'req-1', port: 5000 });
      logger.warn('Redis degraded', { requestId: 'req-2' });
      logger.error('Database failure', { requestId: 'req-3', statusCode: 500 });

      expect(infoSpy).toHaveBeenCalledTimes(1);
      const infoPayload = JSON.parse(infoSpy.mock.calls[0][0]);
      expect(infoPayload).toMatchObject({
        level: 'info',
        message: 'Server started',
        requestId: 'req-1',
        port: 5000,
      });
      expect(typeof infoPayload.timestamp).toBe('string');

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(warnSpy.mock.calls[0][0]).level).toBe('warn');

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(errorSpy.mock.calls[0][0]).level).toBe('error');
    });
  });

  describe('2. Sensitive Information Redaction', () => {
    it('redacts passwords, tokens, cookies, encryption keys, DB URLs, and buffers', () => {
      const sanitized = redactSensitiveData({
        username: 'student1',
        password: 'SuperSecretPassword!',
        authToken: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
        cookie: 'token=abc123',
        authorization: 'Bearer my-secret-jwt-token',
        storageEncryptionSecret: '0123456789abcdef',
        databaseUrl: 'postgresql://postgres:secretpass@db:5432/cloud_virtual_lab',
        rawBuffer: Buffer.from('private file contents'),
        nested: {
          jwtSecret: 'another-secret',
          safeField: 'visible',
        },
      }) as Record<string, any>;

      expect(sanitized.username).toBe('student1');
      expect(sanitized.password).toBe('[REDACTED]');
      expect(sanitized.authToken).toBe('[REDACTED]');
      expect(sanitized.cookie).toBe('[REDACTED]');
      expect(sanitized.authorization).toBe('[REDACTED]');
      expect(sanitized.storageEncryptionSecret).toBe('[REDACTED]');
      expect(sanitized.databaseUrl).toBe('[REDACTED]');
      expect(sanitized.rawBuffer).toBe('[REDACTED_BUFFER]');
      expect(sanitized.nested.jwtSecret).toBe('[REDACTED]');
      expect(sanitized.nested.safeField).toBe('visible');

      const entry = buildLogEntry(
        'error',
        'Failed connecting to postgresql://admin:mySecret@localhost:5432/db with Bearer abc.def.ghi'
      );
      expect(entry.message).not.toContain('mySecret');
      expect(entry.message).not.toContain('abc.def.ghi');
      expect(entry.message).toContain('postgresql://[REDACTED]@localhost:5432/db');
      expect(entry.message).toContain('Bearer [REDACTED]');
    });
  });

  describe('3. Request ID Correlation & Single-Log Error Handling', () => {
    it('validates incoming X-Request-Id or generates a UUID fallback', () => {
      expect(resolveRequestId('req-custom_123')).toBe('req-custom_123');
      const generated = resolveRequestId('invalid header\r\nvalue');
      expect(generated).toMatch(/^[0-9a-f-]{36}$/i);
    });

    it('logs 2xx as info, 4xx AppError once as warn, and 500 once as error without leaking secrets', async () => {
      process.env.ENABLE_TEST_ACCESS_LOGS = 'true';
      process.env.NODE_ENV = 'production';

      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const testApp = express();
      testApp.use(requestLogger);

      testApp.get('/ok', (req: Request, res: Response) => {
        res.status(200).json({ ok: true, requestId: req.requestId });
      });
      testApp.get('/bad', (_req: Request, _res: Response, next: NextFunction) => {
        next(new AppError('Invalid input provided', 400));
      });
      testApp.get('/boom', (_req: Request, _res: Response, next: NextFunction) => {
        next(new Error('DB failed at postgresql://user:topsecret@host:5432/db'));
      });
      testApp.use(errorHandler);

      // 1. 200 OK -> echoes X-Request-Id & logs info once
      const okRes = await request(testApp)
        .get('/ok')
        .set('X-Request-Id', 'trace-9g4-1');
      expect(okRes.status).toBe(200);
      expect(okRes.headers['x-request-id']).toBe('trace-9g4-1');
      expect(infoSpy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(infoSpy.mock.calls[0][0]).requestId).toBe('trace-9g4-1');

      // 2. 400 AppError -> logs warn once (no duplicate from requestLogger)
      const badRes = await request(testApp).get('/bad');
      expect(badRes.status).toBe(400);
      expect(badRes.body).toEqual({ success: false, message: 'Invalid input provided' });
      expect(warnSpy).toHaveBeenCalledTimes(1);

      // 3. 500 Unhandled Error -> logs error once with redacted connection string and generic prod message
      const boomRes = await request(testApp).get('/boom');
      expect(boomRes.status).toBe(500);
      expect(boomRes.body).toEqual({
        success: false,
        message: 'An unexpected internal server error occurred.',
      });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const errLog = JSON.parse(errorSpy.mock.calls[0][0]);
      expect(errLog.level).toBe('error');
      expect(errLog.errorMessage).not.toContain('topsecret');
      expect(errLog.errorMessage).toContain('postgresql://[REDACTED]@host:5432/db');
    });
  });
});
