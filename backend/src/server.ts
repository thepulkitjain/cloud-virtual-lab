import { createApp } from './app';
import envConfig from './config/env.config';
import { prisma } from './config/database';
import { redisService } from './services/redis/redis.service';
import { logger } from './utils/logger';

const PORT = envConfig.port;
const app = createApp();

const server = app.listen(PORT, async () => {
  logger.info('Virtual Lab & Secure Storage API started', {
    port: PORT,
    environment: envConfig.nodeEnv,
    allowedClientUrl: envConfig.clientUrl,
    storageDriver: envConfig.storageDriver,
  });

  if (envConfig.redisEnabled) {
    try {
      await redisService.connect();
      logger.info('Distributed security active: Redis rate limiting and token revocation ready');
    } catch (err: any) {
      logger.warn('Redis offline at startup; in-memory fallback active', {
        reason: err?.message || 'Connection failed',
      });
    }
  } else {
    logger.info('Redis disabled via configuration; in-memory fallback active');
  }
});

// Graceful shutdown handling
const handleShutdown = async (signal: string) => {
  logger.info('Initiating graceful shutdown', { signal });
  server.close(async () => {
    try {
      await redisService.disconnect();
      logger.info('Redis connection closed cleanly');
      await prisma.$disconnect();
      logger.info('PostgreSQL database connection closed cleanly');
      process.exit(0);
    } catch (err: any) {
      logger.error('Error during shutdown disconnect', {
        error: err?.message || 'Unknown shutdown error',
      });
      process.exit(1);
    }
  });

  // Force close after 10 seconds if hanging
  setTimeout(() => {
    logger.error('Forced shutdown: connections did not close in time');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

export default server;
