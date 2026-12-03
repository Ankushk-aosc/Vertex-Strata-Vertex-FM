import { isIP } from 'node:net';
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
  /**
   * Staff MFA baseline (P0-05): "required" (default) refuses staff tokens without MFA evidence (403 MFA_REQUIRED).
   * "off" is for local development against a Keycloak without the AMR mapper only; production refuses it.
   * Step-up MFA on sensitive actions is always on.
   */
  MFA_ENFORCEMENT: z.enum(['required', 'off']).default('required'),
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
  /**
   * Groq (OpenAI-compatible chat completions), chosen by the product owner on 2026-12-02 for the demo (D-15). Used only
   * when GROQ_API_KEY is set; tried after Anthropic and before the fallback.
   */
  GROQ_API_KEY: z.string().optional(),
  GROQ_API_URL: url.default('https://api.groq.com/openai/v1'),
  AI_GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  /**
   * AI-02: Claude on Amazon Bedrock through the Converse API, signed with the default AWS credential chain (the
   * server's IAM role; no key). Used only when AI_BEDROCK_MODEL is set (a model or inference-profile id, e.g.
   * eu.anthropic.claude-haiku-5-5). Tried after Anthropic and before Groq. Model choice: default used, not signed off.
   */
  AI_BEDROCK_MODEL: z.string().optional(),
  AI_BEDROCK_REGION: z.string().min(1).default('eu-north-1'),
  /** Fallback provider (the scripted mock LLM locally). Unset = no fallback. */
  AI_FALLBACK_URL: url.optional(),
  /** Resident-app status webhooks (INT-T-14): the mock resident app's receiver and its HMAC secret. */
  RESIDENT_APP_WEBHOOK_URL: url.default('http://localhost:4010/resident-app/webhooks'),
  RESIDENT_APP_WEBHOOK_SECRET: z.string().min(16),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(20_000),
  AI_MODEL_MAIN: z.string().default('claude-sonnet-5-5'),
  AI_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  /**
   * Production only. No real payments, bank, collections or SMS provider is chosen yet (D-07..D-09), so a hosted demo
   * can only run against the mock providers. That must be switched on explicitly; it is never a silent default, and the
   * API logs a warning at start-up while it is on (docs/14-traceability/BACKEND_AUDIT.md S4).
   */
  ALLOW_MOCK_PROVIDERS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(200),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(100).max(3_600_000).default(10_000),
  /**
   * SF-11: which hops may set X-Forwarded-For (the client address used for rate limits and logs). "none" (default):
   * the socket address, header ignored. A hop count (1-10): the address that many proxies back. Otherwise a comma list
   * of proxy IPs / CIDRs, or the names loopback, linklocal, uniquelocal. "Trust everyone" is not accepted.
   */
  TRUST_PROXY: z
    .string()
    .default('none')
    .transform((v, ctx): false | number | string[] => {
      const value = v.trim();
      if (value === 'none') return false;
      if (/^\d+$/.test(value)) {
        const hops = Number(value);
        if (hops >= 1 && hops <= 10) return hops;
      } else {
        const entries = value.split(',').map((e) => e.trim()).filter(Boolean);
        if (entries.length && entries.every(isProxyEntry)) return entries;
      }
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'must be "none", a hop count 1-10, or a comma list of proxy IPs/CIDRs (loopback, linklocal, uniquelocal allowed)' });
      return z.NEVER;
    }),
  FEATURE_FLAGS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((f) => f.trim()).filter(Boolean)),
});

export type AppConfig = z.infer<typeof configSchema>;

function isProxyEntry(entry: string): boolean {
  if (['loopback', 'linklocal', 'uniquelocal'].includes(entry)) return true;
  const [ip, bits, extra] = entry.split('/');
  if (extra !== undefined || !ip) return false;
  const family = isIP(ip);
  if (!family) return false;
  if (bits === undefined) return true;
  if (!/^\d+$/.test(bits)) return false;
  const n = Number(bits);
  // 0.0.0.0/0 or ::/0 would mean "trust everyone" again.
  return n >= 1 && n <= (family === 4 ? 32 : 128);
}

/** Browser origins allowed to call the API (CORS): the two product apps plus any configured extras. */
export const allowedOrigins = (c: Pick<AppConfig, 'STRATA_APP_URL' | 'FM_APP_URL' | 'CORS_EXTRA_ORIGINS'>): string[] => [...new Set([c.STRATA_APP_URL, c.FM_APP_URL, ...c.CORS_EXTRA_ORIGINS])];

/** Secrets whose local dev values (`dev-only-…`) must never reach production. */
const PRODUCTION_SECRETS = [
  'CURSOR_SECRET',
  'KEYCLOAK_ADMIN_CLIENT_SECRET',
  'LOCAL_MASTER_KEY',
  'S3_SECRET_ACCESS_KEY',
  'PAYMENTS_WEBHOOK_SECRET',
  'COLLECTIONS_WEBHOOK_SECRET',
  'PAYLINK_SIGNING_KEY',
  'RESIDENT_APP_WEBHOOK_SECRET',
] as const;

/** Outbound provider endpoints. Their schema defaults point at apps/mocks, so production must set each one itself. */
const PROVIDER_URLS = ['PAYMENTS_PROVIDER_URL', 'BANK_PROVIDER_URL', 'COLLECTIONS_PROVIDER_URL', 'SMS_PROVIDER_URL', 'RESIDENT_APP_WEBHOOK_URL'] as const;

/** A URL that reaches a local or mock service (localhost, a loopback address, the compose `mocks` service). */
export function isMockOrLocalUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./.test(host) || host === 'mocks' || host.startsWith('mocks.');
  } catch {
    return true;
  }
}

function refuse(problems: string[]): never {
  throw new Error(`Invalid configuration; refusing to start:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProduction = env.NODE_ENV === 'production';
  // NODE_ENV defaults to development, which turns on the local dev defaults below. Pointed at a real identity
  // provider (https), an unset NODE_ENV is almost certainly a deployment that forgot it: refuse rather than run a
  // deployed API on dev secrets and mock providers (BACKEND_AUDIT S4).
  if (!env.NODE_ENV && /^https:\/\//i.test(env.OIDC_ISSUER ?? '')) {
    refuse(['NODE_ENV: must be set (production for a deployed environment); OIDC_ISSUER points at a real identity provider']);
  }
  const input = isProduction ? { ...env } : { ...LOCAL_DEFAULTS, ...stripEmpty(env) };
  const result = configSchema.safeParse(input);
  if (!result.success) refuse(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  const c = result.data;
  if (isProduction) {
    const problems: string[] = [];
    // Authenticated API: browser origins are an explicit HTTPS allow-list in production.
    for (const [key, value] of [['STRATA_APP_URL', c.STRATA_APP_URL], ['FM_APP_URL', c.FM_APP_URL], ...c.CORS_EXTRA_ORIGINS.map((o) => ['CORS_EXTRA_ORIGINS', o])] as const) {
      if (!value.startsWith('https://')) problems.push(`${key}: must use https in production`);
    }
    // SF-13: tokens are verified against keys fetched from the identity provider; over plain http those keys (and so
    // every sign-in) could be swapped in transit.
    for (const [key, value] of [['OIDC_ISSUER', c.OIDC_ISSUER], ['OIDC_JWKS_URL', c.OIDC_JWKS_URL]] as const) {
      if (value !== undefined && !value.startsWith('https://')) problems.push(`${key}: must use https in production`);
    }
    if (c.MFA_ENFORCEMENT !== 'required') problems.push('MFA_ENFORCEMENT: must be "required" in production (staff MFA, P0-05)');
    for (const key of PRODUCTION_SECRETS) {
      if (c[key]?.startsWith('dev-only-')) problems.push(`${key}: the local dev value is not allowed in production`);
    }
    // Provider endpoints: set explicitly, over https, and not a local or mock service, unless mock providers are
    // switched on for a demo deployment (ALLOW_MOCK_PROVIDERS=true).
    const endpoints: Array<[string, string | undefined, boolean]> = [...PROVIDER_URLS.map((k): [string, string | undefined, boolean] => [k, env[k], true]), ['AI_FALLBACK_URL', env.AI_FALLBACK_URL, false]];
    for (const [key, raw, required] of endpoints) {
      if (!raw) {
        if (required) problems.push(`${key}: must be set in production (the default is the local mock provider)`);
        continue;
      }
      if (c.ALLOW_MOCK_PROVIDERS) continue;
      if (isMockOrLocalUrl(raw)) problems.push(`${key}: points at a local or mock service; set ALLOW_MOCK_PROVIDERS=true only for a demo deployment`);
      else if (!raw.startsWith('https://')) problems.push(`${key}: must use https in production`);
    }
    // Email: TLS to the relay (smtps://). A plain smtp:// relay is allowed only with mock providers (demo, e.g. Mailpit).
    if (!c.SMTP_URL.startsWith('smtps://') && !c.ALLOW_MOCK_PROVIDERS) problems.push('SMTP_URL: must use smtps:// (TLS) in production');
    if (problems.length) refuse(problems);
  }
  return c;
}

function stripEmpty(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
}
