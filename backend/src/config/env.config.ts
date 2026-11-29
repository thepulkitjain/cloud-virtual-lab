import dotenv from 'dotenv';
import path from 'path';

// Load .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface AppConfig {
  port: number;
  nodeEnv: string;
  clientUrl: string;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  cookieSameSite: string;
  cookieSecure: boolean;
  storageDriver: string;
  storageEncryptionSecret: string;
  storageUploadPath: string;
  s3Bucket?: string;
  s3Region?: string;
  s3Endpoint?: string;
  s3ForcePathStyle?: boolean;
  maxFileSizeMb: number;
  defaultUserQuotaMb: number;
  adminEmail: string;
  redisEnabled: boolean;
  redisUrl?: string;
  redisHost: string;
  redisPort: number;
  redisPassword?: string;
  redisDb: number;
  redisKeyPrefix: string;
  redisRequired: boolean;
  simulatorStateTtlSeconds: number;
}

export const PLACEHOLDER_JWT_SECRET =
  'super_secret_jwt_signing_key_change_in_production_min32chars';
export const PLACEHOLDER_STORAGE_ENCRYPTION_SECRET =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
export const PLACEHOLDER_POSTGRES_PASSWORDS = ['postgres', 'postgrespassword'] as const;
export const PLACEHOLDER_ADMIN_PASSWORDS = [
  'AdminSecurePassword123!',
  'Admin@Lab2026!',
] as const;

/**
 * Validates critical environment variables at startup.
 * Prevents server from starting with insecure or missing credentials in production.
 */
export const validateEnvironment = (): AppConfig => {
  const isProduction = process.env.NODE_ENV === 'production';
  const errors: string[] = [];

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl && process.env.NODE_ENV !== 'test') {
    errors.push('DATABASE_URL is required but not set.');
  }

  if (isProduction) {
    const postgresPassword = process.env.POSTGRES_PASSWORD;
    if (
      postgresPassword !== undefined &&
      (!postgresPassword ||
        (PLACEHOLDER_POSTGRES_PASSWORDS as readonly string[]).includes(postgresPassword))
    ) {
      errors.push(
        'POSTGRES_PASSWORD must not be empty or use a default placeholder value in production mode.'
      );
    }

    if (databaseUrl) {
      try {
        const parsedDbUrl = new URL(databaseUrl);
        const dbPassword = decodeURIComponent(parsedDbUrl.password || '');
        if (
          !dbPassword ||
          (PLACEHOLDER_POSTGRES_PASSWORDS as readonly string[]).includes(dbPassword)
        ) {
          errors.push(
            'DATABASE_URL must use a non-placeholder database password in production mode.'
          );
        }
      } catch {
        errors.push('DATABASE_URL must be a valid connection URL in production mode.');
      }
    }

    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      errors.push('ADMIN_PASSWORD is required in production mode.');
    } else if ((PLACEHOLDER_ADMIN_PASSWORDS as readonly string[]).includes(adminPassword)) {
      errors.push('ADMIN_PASSWORD must not use a default placeholder value in production mode.');
    }
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (isProduction) {
    if (!jwtSecret) {
      errors.push('JWT_SECRET is required in production mode.');
    } else if (jwtSecret.length < 32) {
      errors.push('JWT_SECRET must be at least 32 characters long in production mode.');
    } else if (jwtSecret === PLACEHOLDER_JWT_SECRET) {
      errors.push('JWT_SECRET must not use the default placeholder value in production mode.');
    }
  }

  const encryptionSecret = process.env.STORAGE_ENCRYPTION_SECRET;
  if (isProduction) {
    if (!encryptionSecret) {
      errors.push('STORAGE_ENCRYPTION_SECRET is required in production mode.');
    } else if (!/^[0-9a-fA-F]{64}$/.test(encryptionSecret)) {
      errors.push(
        'STORAGE_ENCRYPTION_SECRET must be a 64-character hexadecimal string in production mode.'
      );
    } else if (encryptionSecret.toLowerCase() === PLACEHOLDER_STORAGE_ENCRYPTION_SECRET) {
      errors.push(
        'STORAGE_ENCRYPTION_SECRET must not use the default placeholder value in production mode.'
      );
    }
  }

  const storageDriver = (process.env.STORAGE_DRIVER || 'local').toLowerCase().trim();
  if (storageDriver === 's3' && !process.env.S3_BUCKET && isProduction) {
    errors.push('S3_BUCKET is required when STORAGE_DRIVER is set to "s3" in production.');
  }

  if (errors.length > 0) {
    console.error('❌ Critical Environment Configuration Error(s):');
    errors.forEach((err) => console.error(`   - ${err}`));
    throw new Error(`Environment validation failed:\n${errors.join('\n')}`);
  }

  return {
    port: parseInt(process.env.PORT || '5000', 10),
    nodeEnv: process.env.NODE_ENV || 'development',
    clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    databaseUrl: databaseUrl || '',
    jwtSecret: jwtSecret || 'super_secret_jwt_signing_key_change_in_production_min32chars',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
    cookieSameSite: process.env.COOKIE_SAME_SITE || (isProduction ? 'strict' : 'lax'),
    cookieSecure: process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : isProduction,
    storageDriver: storageDriver,
    storageEncryptionSecret:
      encryptionSecret || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    storageUploadPath: process.env.STORAGE_UPLOAD_PATH || '../storage/uploads',
    s3Bucket: process.env.S3_BUCKET,
    s3Region: process.env.S3_REGION || 'us-east-1',
    s3Endpoint: process.env.S3_ENDPOINT,
    s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB || '25', 10),
    defaultUserQuotaMb: parseInt(process.env.DEFAULT_USER_QUOTA_MB || '100', 10),
    adminEmail: process.env.ADMIN_EMAIL || 'admin@virtuallab.edu',
    redisEnabled: process.env.REDIS_ENABLED !== 'false',
    redisUrl: process.env.REDIS_URL,
    redisHost: process.env.REDIS_HOST || 'localhost',
    redisPort: parseInt(process.env.REDIS_PORT || '6379', 10),
    redisPassword: process.env.REDIS_PASSWORD || undefined,
    redisDb: parseInt(process.env.REDIS_DB || '0', 10),
    redisKeyPrefix: process.env.REDIS_KEY_PREFIX || 'cvl:',
    redisRequired: process.env.REDIS_REQUIRED === 'true',
    simulatorStateTtlSeconds: Math.max(
      1,
      parseInt(process.env.SIMULATOR_STATE_TTL_SECONDS || '3600', 10) || 3600
    ),
  };
};

export const envConfig = validateEnvironment();
export default envConfig;
