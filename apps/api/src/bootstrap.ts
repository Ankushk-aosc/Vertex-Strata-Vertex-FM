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
import { healthBody } from './core/health.controller';
import { PinoNestLogger, createLogger } from './core/logging';
import { toProblem } from './core/problem.filter';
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

  const adapter = new FastifyAdapter({
    trustProxy: true,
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
  fastify.decorateRequest('traceId', '');
  fastify.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    req.traceId = resolveTraceId(req.headers.traceparent);
    reply.header('X-Request-Id', req.id);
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
