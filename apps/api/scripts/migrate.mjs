// Runs SQL migrations from apps/api/migrations as the `migrator` role (docs/13-devops/MIGRATIONS.md).
// Usage: node scripts/migrate.mjs up | status
// node-pg-migrate takes a Postgres advisory lock, so concurrent runs are safe.
import { runner } from 'node-pg-migrate';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCAL_DEFAULT = 'postgres://migrator:dev-only-migrator-password@localhost:5432/vertex';
const here = dirname(fileURLToPath(import.meta.url));
const command = process.argv[2] ?? 'up';

const databaseUrl = process.env.DATABASE_MIGRATOR_URL || (process.env.NODE_ENV === 'production' ? '' : LOCAL_DEFAULT);
if (!databaseUrl) {
  console.error('DATABASE_MIGRATOR_URL is required in production');
  process.exit(1);
}

const options = {
  databaseUrl,
  dir: join(here, '..', 'migrations'),
  migrationsTable: 'pgmigrations',
  checkOrder: true,
  log: (msg) => console.info(msg),
};

try {
  if (command === 'up') {
    const ran = await runner({ ...options, direction: 'up' });
    console.info(ran.length ? `Applied ${ran.length} migration(s): ${ran.map((m) => m.name).join(', ')}` : 'Database is up to date');
  } else if (command === 'status') {
    const pending = await runner({ ...options, direction: 'up', dryRun: true });
    console.info(pending.length ? `Pending: ${pending.map((m) => m.name).join(', ')}` : 'No pending migrations');
  } else {
    console.error(`Unknown command "${command}". Down migrations are not supported: write a new forward migration.`);
    process.exit(1);
  }
} catch (err) {
  console.error(err);
  process.exit(1);
}
