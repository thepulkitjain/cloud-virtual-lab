import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  validateEnvironment,
  PLACEHOLDER_JWT_SECRET,
  PLACEHOLDER_STORAGE_ENCRYPTION_SECRET,
  PLACEHOLDER_POSTGRES_PASSWORDS,
  PLACEHOLDER_ADMIN_PASSWORDS,
} from '../config/env.config';
import { initializeRedisOnStartup } from '../services/redis/redis-startup';

describe('Phase 9G.7: Production Environment & Redis Startup Enforcement', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  describe('1. Redis Startup Enforcement', () => {
    it('aborts startup with exit code 1 when REDIS_REQUIRED=true and Redis connection fails', async () => {
      const onFatalError = vi.fn();
      const connect = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

      const connected = await initializeRedisOnStartup({
        redisEnabled: true,
        redisRequired: true,
        connect,
        onFatalError,
      });

      expect(connected).toBe(false);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(onFatalError).toHaveBeenCalledWith(1);
    });

    it('aborts startup with exit code 1 when REDIS_REQUIRED=true and REDIS_ENABLED=false', async () => {
      const onFatalError = vi.fn();
      const connect = vi.fn();

      const connected = await initializeRedisOnStartup({
        redisEnabled: false,
        redisRequired: true,
        connect,
        onFatalError,
      });

      expect(connected).toBe(false);
      expect(connect).not.toHaveBeenCalled();
      expect(onFatalError).toHaveBeenCalledWith(1);
    });

    it('preserves in-memory fallback when REDIS_REQUIRED=false and Redis connection fails', async () => {
      const onFatalError = vi.fn();
      const connect = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

      const connected = await initializeRedisOnStartup({
        redisEnabled: true,
        redisRequired: false,
        connect,
        onFatalError,
      });

      expect(connected).toBe(false);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(onFatalError).not.toHaveBeenCalled();
    });

    it('succeeds without fatal exit when Redis connects cleanly', async () => {
      const onFatalError = vi.fn();
      const connect = vi.fn().mockResolvedValue(null);

      const connected = await initializeRedisOnStartup({
        redisEnabled: true,
        redisRequired: true,
        connect,
        onFatalError,
      });

      expect(connected).toBe(true);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(onFatalError).not.toHaveBeenCalled();
    });
  });

  describe('2. Production Environment Validation', () => {
    const validJwt = 'a'.repeat(64);
    const validHexKey = 'f'.repeat(64);
    const validDbUrl = 'postgresql://user:StrongDbPass123!@localhost:5432/cloud_virtual_lab';
    const validAdminPass = 'StrongAdminPass987!';

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('accepts valid non-placeholder production secrets', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = validJwt;
      process.env.STORAGE_ENCRYPTION_SECRET = validHexKey;
      process.env.ADMIN_PASSWORD = validAdminPass;

      const config = validateEnvironment();

      expect(config.nodeEnv).toBe('production');
      expect(config.jwtSecret).toBe(validJwt);
      expect(config.storageEncryptionSecret).toBe(validHexKey);
      expect(config.cookieSecure).toBe(true);
    });

    it('rejects the .env.example placeholder JWT_SECRET in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = PLACEHOLDER_JWT_SECRET;
      process.env.STORAGE_ENCRYPTION_SECRET = validHexKey;
      process.env.ADMIN_PASSWORD = validAdminPass;

      expect(() => validateEnvironment()).toThrow(/placeholder/i);
    });

    it('rejects the .env.example placeholder STORAGE_ENCRYPTION_SECRET in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = validJwt;
      process.env.STORAGE_ENCRYPTION_SECRET = PLACEHOLDER_STORAGE_ENCRYPTION_SECRET;
      process.env.ADMIN_PASSWORD = validAdminPass;

      expect(() => validateEnvironment()).toThrow(/placeholder/i);
    });

    it('rejects non-64-hex STORAGE_ENCRYPTION_SECRET values in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = validJwt;
      process.env.STORAGE_ENCRYPTION_SECRET = 'not-a-64-char-hex-key';
      process.env.ADMIN_PASSWORD = validAdminPass;

      expect(() => validateEnvironment()).toThrow(/64-character hexadecimal/i);
    });

    it('rejects short JWT_SECRET values in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = 'too-short';
      process.env.STORAGE_ENCRYPTION_SECRET = validHexKey;
      process.env.ADMIN_PASSWORD = validAdminPass;

      expect(() => validateEnvironment()).toThrow(/at least 32 characters/i);
    });

    it('rejects missing ADMIN_PASSWORD in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = validJwt;
      process.env.STORAGE_ENCRYPTION_SECRET = validHexKey;
      delete process.env.ADMIN_PASSWORD;

      expect(() => validateEnvironment()).toThrow(/ADMIN_PASSWORD is required/i);
    });

    it('rejects placeholder ADMIN_PASSWORD in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = validDbUrl;
      process.env.JWT_SECRET = validJwt;
      process.env.STORAGE_ENCRYPTION_SECRET = validHexKey;
      process.env.ADMIN_PASSWORD = PLACEHOLDER_ADMIN_PASSWORDS[0];

      expect(() => validateEnvironment()).toThrow(/ADMIN_PASSWORD must not use a default placeholder/i);
    });

    it('rejects placeholder POSTGRES_PASSWORD and DATABASE_URL password in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.POSTGRES_PASSWORD = PLACEHOLDER_POSTGRES_PASSWORDS[1];
      process.env.DATABASE_URL = `postgresql://postgres:${PLACEHOLDER_POSTGRES_PASSWORDS[1]}@localhost:5432/cloud_virtual_lab`;
      process.env.JWT_SECRET = validJwt;
      process.env.STORAGE_ENCRYPTION_SECRET = validHexKey;
      process.env.ADMIN_PASSWORD = validAdminPass;

      expect(() => validateEnvironment()).toThrow(/POSTGRES_PASSWORD/i);
    });

    it('preserves development and test fallback defaults when secrets are unset', () => {
      process.env.NODE_ENV = 'test';
      delete process.env.JWT_SECRET;
      delete process.env.STORAGE_ENCRYPTION_SECRET;

      const config = validateEnvironment();

      expect(config.jwtSecret).toBe(PLACEHOLDER_JWT_SECRET);
      expect(config.storageEncryptionSecret).toBe(PLACEHOLDER_STORAGE_ENCRYPTION_SECRET);
    });
  });
});
