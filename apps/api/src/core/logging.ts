import type { LoggerService } from '@nestjs/common';
import pino, { type DestinationStream, type Logger } from 'pino';

/**
 * Structured JSON logging (docs/13-devops/LOGGING.md). SEC-14: logs never contain credentials, tokens,
 * secrets or bank numbers. Two layers:
 *  1. pino redact paths for known header locations;
 *  2. a deep key-based scrub of every logged object, so nested fields are caught wherever they appear.
 * Request bodies are never logged.
 */

export const REDACTED = '[REDACTED]';

const SENSITIVE_KEY =
  /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|password|passwd|pass|pin|secret|.*[-_]?secret|.*[-_]?token|.*api[-_]?key|private[-_]?key|bank[-_]?account.*|account[-_]?no.*|account[-_]?number|bsb|card[-_]?number|cvv|tfn)$/i;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

export function scrub(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (value instanceof Error || value instanceof Date || Buffer.isBuffer(value)) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? REDACTED : scrub(v, depth + 1);
  }
  return out;
}

export interface LoggerOptions {
  level: string;
  env: string;
  service?: string;
  /** Tests pass a stream to capture output. */
  destination?: DestinationStream;
}

export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      level: options.level,
      base: { service: options.service ?? 'vertex-api', env: options.env },
      messageKey: 'msg',
      timestamp: () => `,"ts":"${new Date().toISOString()}"`,
      formatters: {
        level: (label) => ({ level: label }),
        log: (obj) => scrub(obj) as Record<string, unknown>,
      },
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'headers.authorization', 'headers.cookie'],
        censor: REDACTED,
      },
      serializers: { err: serializeError },
    },
    options.destination,
  );
}

/**
 * Error serializer: message, type, stack and safe database fields only.
 * Postgres `detail` ("Failing row contains (...)") and `where` can carry row data, so they are dropped.
 */
export function serializeError(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) return { message: String(err) };
  const e = err as Error & Record<string, unknown>;
  const out: Record<string, unknown> = { type: e.name, message: e.message, stack: e.stack };
  for (const key of ['code', 'status', 'statusCode', 'constraint', 'table', 'schema', 'column', 'routine']) {
    if (e[key] !== undefined) out[key] = e[key];
  }
  return out;
}

/** Routes NestJS's own logging (bootstrap, route mapping) through the same pino logger. */
export class PinoNestLogger implements LoggerService {
  constructor(private readonly logger: Logger) {}

  log(message: unknown, context?: string): void {
    this.logger.info({ context }, String(message));
  }
  error(message: unknown, stackOrContext?: string, context?: string): void {
    if (message instanceof Error) this.logger.error({ context: stackOrContext, err: message }, message.message);
    else this.logger.error({ context: context ?? stackOrContext }, String(message));
  }
  warn(message: unknown, context?: string): void {
    this.logger.warn({ context }, String(message));
  }
  debug(message: unknown, context?: string): void {
    this.logger.debug({ context }, String(message));
  }
  verbose(message: unknown, context?: string): void {
    this.logger.trace({ context }, String(message));
  }
}
