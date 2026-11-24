import { z } from 'zod';

/**
 * Runtime configuration, validated at startup (docs/13-devops/CONFIGURATION.md).
 * The process refuses to start on invalid config.
 *
 * Outside production, missing values fall back to the local docker-compose defaults
 * (the same dummy values as .env.example) so a clean checkout runs without a .env file.
 * In production every required value must be supplied by the environment.
 */

const LOCAL_DEFAULTS = {
  PORT: '3000',
  LOG_LEVEL: 'info',
  DATABASE_URL: 'postgres://app_user:dev-only-app-password@localhost:5432/vertex',
  REDIS_URL: 'redis://localhost:6379',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'ap-southeast-2',
  S3_BUCKET_QUARANTINE: 'vertex-quarantine',
  S3_BUCKET_DOCS: 'vertex-docs',
  OIDC_ISSUER: 'http://localhost:8080/realms/vertex',
  OIDC_AUDIENCE: 'vertex-api',
  PUBLIC_BASE_URL: 'http://localhost:5173',
  SMTP_URL: 'smtp://localhost:1025',
  CLAMAV_HOST: 'localhost:3310',
  CURSOR_SECRET: 'dev-only-cursor-secret-not-for-production',
  ENCRYPTION_KEY: 'dev-only-0123456789abcdef0123456',
} as const;

const url = z.string().url();

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']),
  DATABASE_URL: url,
  DATABASE_MIGRATOR_URL: url.optional(),
  REDIS_URL: url,
  S3_ENDPOINT: url,
  S3_REGION: z.string().min(1),
  S3_BUCKET_QUARANTINE: z.string().min(1),
  S3_BUCKET_DOCS: z.string().min(1),
  OIDC_ISSUER: url,
  OIDC_AUDIENCE: z.string().min(1),
  STRATA_TRUST_ACCOUNTS_JSON: z.string().optional(),
  /** Versioned CRN adapter/profile ID. Unknown or unapproved profiles remain unavailable. */
  STRATA_CRN_PROFILE: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,99}$/).optional(),
  PUBLIC_BASE_URL: url,
  SMTP_URL: url,
  CLAMAV_HOST: z.string().min(1),
  /** HMAC key for pagination cursors (docs/07-api/PAGINATION.md). */
  CURSOR_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** Master encryption key for Restricted data like bank account numbers (AES-256-GCM). */
  ENCRYPTION_KEY: z.string().refine((value) => Buffer.byteLength(value, 'utf8') === 32, 'must be exactly 32 bytes').optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL_MAIN: z.string().default('claude-sonnet-5-5'),
  AI_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  FEATURE_FLAGS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((f) => f.trim()).filter(Boolean)),
});

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProduction = env.NODE_ENV === 'production';
  const input = isProduction ? { ...env } : { ...LOCAL_DEFAULTS, ...stripEmpty(env) };
  const result = configSchema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration; refusing to start:\n${issues}`);
  }
  if (isProduction && result.data.CURSOR_SECRET.startsWith('dev-only-')) {
    throw new Error('Invalid configuration; refusing to start:\n  - CURSOR_SECRET: the local dev value is not allowed in production');
  }
  if (isProduction && (!result.data.ENCRYPTION_KEY || result.data.ENCRYPTION_KEY.startsWith('dev-only-'))) {
    throw new Error('Invalid configuration; refusing to start:\n  - ENCRYPTION_KEY: an approved key is required in production');
  }
  return result.data;
}

function stripEmpty(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
}
