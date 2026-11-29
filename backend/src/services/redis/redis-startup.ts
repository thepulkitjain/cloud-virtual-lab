import envConfig from '../../config/env.config';
import { logger } from '../../utils/logger';
import { redisService } from './redis.service';

export interface RedisStartupOptions {
  redisEnabled?: boolean;
  redisRequired?: boolean;
  connect?: () => Promise<unknown>;
  onFatalError?: (code: number) => void;
}

/**
 * Initializes the Redis connection at startup.
 * Exits/aborts via onFatalError when REDIS_REQUIRED=true and Redis is unreachable or disabled;
 * otherwise falls back to in-memory stores.
 */
export async function initializeRedisOnStartup(
  options: RedisStartupOptions = {}
): Promise<boolean> {
  const redisEnabled = options.redisEnabled ?? envConfig.redisEnabled;
  const redisRequired = options.redisRequired ?? envConfig.redisRequired;
  const connect = options.connect ?? (() => redisService.connect());
  const onFatalError = options.onFatalError ?? ((code: number) => process.exit(code));

  if (!redisEnabled) {
    if (redisRequired) {
      logger.error('Redis is disabled while REDIS_REQUIRED=true; aborting startup');
      onFatalError(1);
      return false;
    }
    logger.info('Redis disabled via configuration; in-memory fallback active');
    return false;
  }

  try {
    await connect();
    logger.info('Distributed security active: Redis rate limiting and token revocation ready');
    return true;
  } catch (err: any) {
    const reason = err?.message || 'Connection failed';
    if (redisRequired) {
      logger.error(
        'Redis connection failed at startup while REDIS_REQUIRED=true; aborting startup',
        { reason }
      );
      onFatalError(1);
      return false;
    }

    logger.warn('Redis offline at startup; in-memory fallback active', {
      reason,
    });
    return false;
  }
}
