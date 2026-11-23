import 'reflect-metadata';
import { loadConfig } from './config';
import { createDb } from './core/database';
import { seedStrataDemo } from './strata/demo-seed';

async function main(): Promise<void> {
  const db = createDb(loadConfig().DATABASE_URL);
  try {
    const tenants = await seedStrataDemo(db);
    for (const tenant of tenants) {
      console.info(`${tenant.name}: ${tenant.schemes.map(({ name, lotCount }) => `${name} (${lotCount} lots)`).join(', ')}`);
    }
  } finally {
    await db.destroy();
  }
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
