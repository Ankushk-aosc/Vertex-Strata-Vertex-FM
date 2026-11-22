import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { loadConfig } from './config';

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await createApp();
  await app.listen({ port: config.PORT, host: '0.0.0.0' });
  Logger.log(`vertex-api listening on http://localhost:${config.PORT} (${config.NODE_ENV})`, 'Bootstrap');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
