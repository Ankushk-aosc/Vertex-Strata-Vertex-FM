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
  STRATA_APP_URL: 'http://localhost:5173',
  FM_APP_URL: 'http://localhost:5174',
  SMTP_URL: 'smtp://localhost:1025',
  CLAMAV_HOST: 'localhost:3310',
  CURSOR_SECRET: 'dev-only-cursor-secret-not-for-production',
  KEYCLOAK_ADMIN_CLIENT_SECRET: 'dev-only-vertex-api-admin-secret',
  LOCAL_MASTER_KEY: 'dev-only-local-master-key-not-for-production',
  S3_ACCESS_KEY_ID: 'vertex-dev',
  S3_SECRET_ACCESS_KEY: 'dev-only-s3-secret',
  PAYMENTS_WEBHOOK_SECRET: 'dev-only-mock-payments-secret',
  COLLECTIONS_WEBHOOK_SECRET: 'dev-only-mock-collections-secret',
  PAYLINK_SIGNING_KEY: 'dev-only-paylink-signing-key-not-for-production',
  AI_FALLBACK_URL: 'http://localhost:4010/llm',
  RESIDENT_APP_WEBHOOK_SECRET: 'dev-only-mock-resident-secret',
} as const;

const url = z.string().url();

/** A bare web origin (scheme://host[:port], no path), normalised without a trailing slash. "*" is not an origin. */
const origin = z
  .string()
  .transform((v) => v.replace(/\/+$/, ''))
  .refine((v) => {
    if (v.includes('*')) return false; // no wildcard origins, including wildcard subdomains
    try {
      const u = new URL(v);
      return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === v;
    } catch {
      return false;
    }
  }, 'must be an origin such as https://strata.example.com (scheme and host, no path, not "*")');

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
  /** Static keys for the local S3-compatible store; a deployed environment uses an IAM role (SECRETS.md) and leaves these unset. */
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  OIDC_ISSUER: url,
  OIDC_AUDIENCE: z.string().min(1),
  /** JWKS endpoint; defaults to Keycloak's `<issuer>/protocol/openid-connect/certs`. */
  OIDC_JWKS_URL: url.optional(),
  /** How long resolved memberships and roles are cached (ADR-016: revocation takes effect within this window). */
  AUTH_ROLE_CACHE_SECONDS: z.coerce.number().int().min(0).max(300).default(60),
  /** Service-account client used only to switch a user's active tenant (Keycloak admin API). */
  KEYCLOAK_ADMIN_CLIENT_ID: z.string().min(1).default('vertex-api-admin'),
  KEYCLOAK_ADMIN_CLIENT_SECRET: z.string().optional(),
  /**
   * Public origins of the two product apps (each on its own domain, e.g. https://strata.<domain>,
   * https://fm.<domain>). They are the only browser origins the API accepts (CORS), and the base for links the
   * API generates for that product (owner portal, emails).
   */
  STRATA_APP_URL: origin,
  FM_APP_URL: origin,
  /** Further allowed browser origins, comma-separated (e.g. a preview deployment). Never "*". */
  CORS_EXTRA_ORIGINS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((o) => o.trim()).filter(Boolean))
    .pipe(z.array(origin)),
  SMTP_URL: url,
  /** Sender for outgoing email (VX-009). */
  MAIL_FROM: z.string().min(3).default('Vertex <no-reply@vertex.local>'),
  /** Mock SMS provider endpoint (apps/mocks POST /sms); a real carrier is UNKNOWN (U-32). */
  SMS_PROVIDER_URL: url.default('http://localhost:4010/sms'),
  /** HMAC key for owner pay-link tokens (VX-023/024, SEC-18). */
  PAYLINK_SIGNING_KEY: z.string().min(32, 'must be at least 32 characters'),
  /** Payments provider API (the mock: apps/mocks /payments). No real provider is chosen (D-08). */
  PAYMENTS_PROVIDER_URL: url.default('http://localhost:4010/payments'),
  /** Mock collections & bank provider endpoints (apps/mocks; D-07/D-09). */
  COLLECTIONS_PROVIDER_URL: url.default('http://localhost:4010/collections'),
  BANK_PROVIDER_URL: url.default('http://localhost:4010/bank'),
  CLAMAV_HOST: z.string().min(1),
  /** HMAC key for pagination cursors (docs/07-api/PAGINATION.md). */
  CURSOR_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** Master key for field envelope encryption (bank account numbers). KMS replaces it when deployed. */
  LOCAL_MASTER_KEY: z.string().min(32, 'must be at least 32 characters'),
  /** Per-provider HMAC secrets for inbound webhooks (AUTHENTICATION.md). One provider (the mock) per kind in the POC. */
  PAYMENTS_WEBHOOK_SECRET: z.string().min(16),
  COLLECTIONS_WEBHOOK_SECRET: z.string().min(16),
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Real provider endpoint (Messages API); used only with ANTHROPIC_API_KEY. Provider approval is decision D-15. */
  AI_PROVIDER_URL: url.default('https://api.anthropic.com'),
  /** Fallback provider (the scripted mock LLM locally). Unset = no fallback. */
  AI_FALLBACK_URL: url.optional(),
  /** Resident-app status webhooks (INT-T-14): the mock resident app's receiver and its HMAC secret. */
  RESIDENT_APP_WEBHOOK_URL: url.default('http://localhost:4010/resident-app/webhooks'),
  RESIDENT_APP_WEBHOOK_SECRET: z.string().min(16),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(20_000),
  AI_DEFAULT_MONTHLY_BUDGET_USD: z.coerce.number().finite().nonnegative().default(50),
  AI_RATE_LIMIT_USER_REQUESTS: z.coerce.number().int().positive().default(10),
  AI_RATE_LIMIT_TENANT_REQUESTS: z.coerce.number().int().positive().default(60),
  AI_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  AI_MODEL_MAIN: z.string().default('claude-sonnet-5-5'),
  AI_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  /** D-15 gate. Tenant configuration cannot activate a live external provider until this is explicitly enabled. */
  AI_EXTERNAL_PROVIDERS_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  EMBEDDING_PROVIDER: z.string().default('mock'),
  EMBEDDING_DIM: z.coerce.number().int().positive().default(1024),
  FEATURE_FLAGS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((f) => f.trim()).filter(Boolean)),
});

export type AppConfig = z.infer<typeof configSchema>;

/** Browser origins allowed to call the API (CORS): the two product apps plus any configured extras. */
export const allowedOrigins = (c: Pick<AppConfig, 'STRATA_APP_URL' | 'FM_APP_URL' | 'CORS_EXTRA_ORIGINS'>): string[] => [...new Set([c.STRATA_APP_URL, c.FM_APP_URL, ...c.CORS_EXTRA_ORIGINS])];

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProduction = env.NODE_ENV === 'production';
  const input = isProduction ? { ...env } : { ...LOCAL_DEFAULTS, ...stripEmpty(env) };
  const result = configSchema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration; refusing to start:\n${issues}`);
  }
  if (isProduction) {
    // Authenticated API: browser origins are an explicit HTTPS allow-list in production.
    for (const [key, value] of [['STRATA_APP_URL', result.data.STRATA_APP_URL], ['FM_APP_URL', result.data.FM_APP_URL], ...result.data.CORS_EXTRA_ORIGINS.map((o) => ['CORS_EXTRA_ORIGINS', o])] as const) {
      if (!value.startsWith('https://')) throw new Error(`Invalid configuration; refusing to start:\n  - ${key}: must use https in production`);
    }
    for (const key of ['CURSOR_SECRET', 'KEYCLOAK_ADMIN_CLIENT_SECRET', 'LOCAL_MASTER_KEY', 'S3_SECRET_ACCESS_KEY', 'PAYMENTS_WEBHOOK_SECRET', 'COLLECTIONS_WEBHOOK_SECRET'] as const) {
      if (result.data[key]?.startsWith('dev-only-')) {
        throw new Error(`Invalid configuration; refusing to start:\n  - ${key}: the local dev value is not allowed in production`);
      }
    }
  }
  return result.data;
}

function stripEmpty(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
}
