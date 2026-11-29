export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  requestId?: string;
  [key: string]: unknown;
}

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|jwt|cookie|authorization|encryption|database_url|databaseurl|connectionstring|privatekey|decrypted|filebuffer|accesskey/i;

const MAX_REDACT_DEPTH = 6;

/**
 * Masks inline secrets such as Bearer tokens, DB URLs with credentials, and key=value tokens.
 */
export function redactStringSecrets(input: string): string {
  return input
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/((?:postgres|postgresql|redis|rediss|mysql):\/\/)[^@\s]+@/gi, '$1[REDACTED]@')
    .replace(/((?:token|password|passwd|secret|jwt)=)[^&\s;]+/gi, '$1[REDACTED]');
}

/**
 * Recursively sanitizes log metadata to prevent leaking passwords, tokens, cookies, keys, or binary payloads.
 */
export function redactSensitiveData(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactStringSecrets(value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Buffer.isBuffer(value)) {
    return '[REDACTED_BUFFER]';
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactStringSecrets(value.message),
    };
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (depth >= MAX_REDACT_DEPTH) {
    return '[MAX_DEPTH]';
  }

  if (seen.has(value)) {
    return '[CIRCULAR]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1, seen));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = redactSensitiveData(val, depth + 1, seen);
    }
  }
  return sanitized;
}

export function buildLogEntry(
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>
): LogEntry {
  const safeMeta = meta
    ? (redactSensitiveData(meta) as Record<string, unknown>)
    : {};

  return {
    timestamp: new Date().toISOString(),
    level,
    message: redactStringSecrets(message),
    ...safeMeta,
  };
}

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const entry = buildLogEntry(level, message, meta);
  const useJson =
    process.env.NODE_ENV === 'production' || process.env.LOG_FORMAT === 'json';

  const output = useJson
    ? JSON.stringify(entry)
    : (() => {
        const { timestamp, level: lvl, message: msg, requestId, ...rest } = entry;
        const reqPart = requestId ? ` [${requestId}]` : '';
        const metaPart = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : '';
        return `[${timestamp}] ${lvl.toUpperCase()}${reqPart} ${msg}${metaPart}`;
      })();

  if (level === 'error') {
    console.error(output);
  } else if (level === 'warn') {
    console.warn(output);
  } else {
    console.info(output);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>): void => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>): void => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>): void => writeLog('error', message, meta),
};

export default logger;
