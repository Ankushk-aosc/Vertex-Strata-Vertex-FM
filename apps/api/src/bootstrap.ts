import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { type FastifyReply, type FastifyRequest, LogController } from 'fastify';
import type { DestinationStream } from 'pino';
import { AppModule } from './app.module';
import { allowedOrigins, loadConfig } from './config';
import { DB } from './core/database';
import { AppError } from './core/errors';
import { RouteTable, isUnsupportedBody } from './core/http-method-media';
import { healthBody } from './core/health.controller';
import { PinoNestLogger, createLogger } from './core/logging';
import { toProblem } from './core/problem.filter';
import { RedisRateLimiter } from './core/rate-limit';
import { checkPostgres, checkRedis } from './core/readiness';
import { type Db, resolveRequestId, resolveTraceId } from './core/request-context';

export const API_PREFIX = 'api/v1';
export const BODY_LIMIT_BYTES = 1_048_576;

/**
 * CORS for the two product apps, which run on their own domains (STRATA_APP_URL, FM_APP_URL) and call this API
 * cross-origin. Only those configured origins are allowed (never "*"); an unlisted origin gets no
 * Access-Control-Allow-Origin, so the browser blocks the response. Auth is a bearer token, not a cookie, so
 * credentials are not allowed. Server-to-server callers (webhooks, health probes) are unaffected by CORS.
 */
export const CORS_ALLOWED_HEADERS = ['Authorization', 'Content-Type', 'Idempotency-Key', 'If-Match', 'X-Request-Id', 'traceparent'];
export const CORS_EXPOSED_HEADERS = ['ETag', 'Location', 'Retry-After', 'X-Request-Id', 'Idempotent-Replayed'];

export interface CreateAppOptions {
  /** Root module; tests pass a module that imports AppModule plus test-only routes. */
  module?: Type;
  /** Log destination; tests capture logs here (SEC-14). Defaults to stdout. */
  logDestination?: DestinationStream;
}

/**
 * Creates the HTTP application. All Nest routes live under /api/v1.
 * Bare /health and /healthz (liveness) and /readyz (readiness) are registered on Fastify directly for probes.
 */
export async function createApp(options: CreateAppOptions = {}): Promise<NestFastifyApplication> {
  const config = loadConfig();
  const logger = createLogger({ level: config.LOG_LEVEL, env: config.NODE_ENV, destination: options.logDestination });
  if (config.NODE_ENV === 'production' && config.ALLOW_MOCK_PROVIDERS) {
    // Demo deployments only (config.ts ALLOW_MOCK_PROVIDERS): say so loudly at every start.
    logger.warn(
      { payments: config.PAYMENTS_PROVIDER_URL, bank: config.BANK_PROVIDER_URL, collections: config.COLLECTIONS_PROVIDER_URL, sms: config.SMS_PROVIDER_URL },
      'ALLOW_MOCK_PROVIDERS is on: payments, bank, collections and SMS may be mock providers. Demo use only; no real money moves.',
    );
  }

  const adapter = new FastifyAdapter({
    // SF-11: X-Forwarded-For is believed only from the configured proxies (TRUST_PROXY); by default from none, so a
    // client cannot pick the address it is rate-limited and logged under.
    trustProxy: typeof config.TRUST_PROXY === 'number' ? hopsTrusted(config.TRUST_PROXY) : config.TRUST_PROXY,
    bodyLimit: BODY_LIMIT_BYTES,
    loggerInstance: logger,
    // Fastify's own per-request lines are off; the onResponse hook below writes one summary line instead.
    logController: new LogController({ disableRequestLogging: true, requestIdLogLabel: 'request_id' }),
    genReqId: (req: { headers: Record<string, string | string[] | undefined> }) =>
      resolveRequestId(req.headers['x-request-id']),
  });

  const app = await NestFactory.create<NestFastifyApplication>(options.module ?? AppModule, adapter, {
    logger: new PinoNestLogger(logger),
    // Inbound provider webhooks are verified over the exact bytes received (docs/10-integrations/AUTHENTICATION.md).
    rawBody: true,
  });
  app.setGlobalPrefix(API_PREFIX);
  app.enableCors({
    origin: allowedOrigins(config),
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: CORS_ALLOWED_HEADERS,
    exposedHeaders: CORS_EXPOSED_HEADERS,
    credentials: false,
    maxAge: 600,
  });

  const fastify = app.getHttpAdapter().getInstance();
  const limiter = new RedisRateLimiter(config.REDIS_URL, config.RATE_LIMIT_MAX, config.RATE_LIMIT_WINDOW_MS, logger);
  fastify.addHook('onClose', async () => limiter.close());
  await limiter.ready();
  const PROBE_PATHS = new Set(['/health', '/healthz', '/readyz']);

  // QA-D06: every route Nest and Fastify register (routes are added at init, after this hook), for 405 + Allow.
  const routes = new RouteTable();
  fastify.addHook('onRoute', (route) => routes.add(route.method, route.url));
  const problemReply = (reply: FastifyReply, req: FastifyRequest, error: AppError) =>
    reply.status(error.status).header('Content-Type', 'application/problem+json; charset=utf-8').send(JSON.stringify(toProblem(error, req)));

  fastify.decorateRequest('traceId', '');
  fastify.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    req.traceId = resolveTraceId(req.headers.traceparent);
    reply.header('X-Request-Id', req.id);
    const path = req.url.split('?')[0] ?? '';
    if (!PROBE_PATHS.has(path)) {
      const key = `ip:${req.ip ?? 'unknown'}`;
      const decision = await limiter.check(key);
      if (!decision.allowed) {
        const problem = toProblem(
          new AppError(429, 'RATE_LIMITED', { detail: 'Rate limit exceeded. Retry later.', retryAfter: decision.retryAfterSeconds }),
          req,
        );
        return reply
          .status(429)
          .header('Retry-After', String(decision.retryAfterSeconds))
          .header('Content-Type', 'application/problem+json; charset=utf-8')
          .send(JSON.stringify(problem));
      }
    }
    // QA-D06: a path that exists for other methods is 405 with Allow (not 404); a body that is not JSON is 415.
    if (req.routeOptions.url === undefined) {
      const allow = routes.allowed(path);
      if (allow.length) {
        reply.header('Allow', allow.join(', '));
        return problemReply(reply, req, new AppError(405, 'METHOD_NOT_ALLOWED', { detail: `${req.method} is not supported here; use ${allow.join(', ')}` }));
      }
    } else if (isUnsupportedBody(req.method, req.headers)) {
      return problemReply(reply, req, new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', { detail: 'The request body must be JSON (Content-Type: application/json)' }));
    }
  });
  // SEC-15: API security headers on every response.
  fastify.addHook('onSend', async (_req: FastifyRequest, reply: FastifyReply) => {
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    // API responses hold tenant data (ledgers, contacts): never kept by browsers or shared caches, so Back after
    // sign-out cannot show them (QA UISEC-11). A route that sets its own Cache-Control keeps it.
    if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
  });
  // One summary line per request (LOGGING.md). Headers and bodies are never logged.
  fastify.addHook('onResponse', async (req: FastifyRequest, reply: FastifyReply) => {
    req.log.info(
      {
        trace_id: req.traceId,
        tenant_id: req.principal?.tenantId,
        user_id: req.principal?.actorId,
        method: req.method,
        route: req.routeOptions.url ?? 'unmatched',
        status: reply.statusCode,
        duration_ms: Math.round(reply.elapsedTime),
      },
      'request completed',
    );
  });

  fastify.get('/health', async () => healthBody());
  fastify.get('/healthz', async () => healthBody());
  const db = app.get<Db>(DB);
  fastify.get('/readyz', async (req, reply) => {
    const [postgres, redis] = await Promise.all([checkPostgres(db), checkRedis(config.REDIS_URL)]);
    const checks = { postgres, redis };
    if (postgres === 'ok' && redis === 'ok') return { status: 'ready', checks };
    const error = new AppError(503, 'DEPENDENCY_UNAVAILABLE', { detail: 'A dependency is unavailable', extensions: { checks } });
    return reply.status(503).header('Content-Type', 'application/problem+json; charset=utf-8').send(JSON.stringify(toProblem(error, req)));
  });

  app.enableShutdownHooks();
  return app;
}

/** TRUST_PROXY as a hop count: believe X-Forwarded-For for that many proxies back from the socket (Fastify trustProxy: n). */
function hopsTrusted(hops: number) {
  return (_address: string, hop: number) => hop < hops;
}
