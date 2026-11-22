import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { healthBody } from './core/health.controller';

export const API_PREFIX = 'api/v1';

/**
 * Creates the HTTP application. All Nest routes live under /api/v1.
 * A bare GET /health is registered on Fastify directly for container and proxy liveness probes.
 */
export async function createApp(): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ trustProxy: true }), {
    bufferLogs: true,
  });
  app.setGlobalPrefix(API_PREFIX);
  app.getHttpAdapter().getInstance().get('/health', async () => healthBody());
  app.enableShutdownHooks();
  return app;
}
