import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loadConfig } from './config';

/**
 * Worker entrypoint (same codebase as the API).
 * VX-001 only validates config and stays alive; the outbox relay, BullMQ queues and Clock-based scheduler
 * are implemented in VX-006.
 */
function main(): void {
  const config = loadConfig();
  const logger = new Logger('Worker');
  logger.log(`vertex-worker started (${config.NODE_ENV}); no queues registered yet`);
  const keepAlive = setInterval(() => undefined, 60_000);
  const stop = (signal: string) => {
    logger.log(`received ${signal}, shutting down`);
    clearInterval(keepAlive);
    process.exit(0);
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

main();
