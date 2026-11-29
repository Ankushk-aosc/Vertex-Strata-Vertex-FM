// One-off database bootstrap for a managed Postgres (AWS RDS): the production twin of
// infra/postgres/init/01-extensions-and-roles.sql, which only runs when a local Docker volume is first created
// and uses dummy passwords. Run it once per environment, before the first `node scripts/migrate.mjs up`, and again
// after rotating either application password (it is idempotent).
//
//   DATABASE_ADMIN_URL=postgres://<rds master>@<host>:5432/vertex?sslmode=require \
//   MIGRATOR_PASSWORD=… APP_USER_PASSWORD=… node scripts/bootstrap-database.mjs
//
// - Connects as the RDS master user (an rds_superuser), which can create the extensions the schema needs.
// - Creates or updates two roles: `migrator` (owns schema objects, runs migrations) and `app_user` (what the API
//   connects as: never a superuser, never BYPASSRLS, ADR-002).
// - With KEYCLOAK_DB_PASSWORD set, also creates the `keycloak` role and its own `keycloak` database (identity data
//   never shares the application database).
// - Passwords come from the environment (in AWS: Secrets Manager into the task), never from this file.
// It does not create schemas or tables: migrations do (docs/13-devops/MIGRATIONS.md).
import pg from 'pg';

const adminUrl = process.env.DATABASE_ADMIN_URL;
const migratorPassword = process.env.MIGRATOR_PASSWORD;
const appPassword = process.env.APP_USER_PASSWORD;
const keycloakPassword = process.env.KEYCLOAK_DB_PASSWORD;
const problems = [];
if (!adminUrl && !process.env.PGHOST) problems.push('DATABASE_ADMIN_URL (or PGHOST/PGUSER/PGPASSWORD) is required');
const passwords = [['MIGRATOR_PASSWORD', migratorPassword], ['APP_USER_PASSWORD', appPassword]];
if (keycloakPassword !== undefined) passwords.push(['KEYCLOAK_DB_PASSWORD', keycloakPassword]);
for (const [name, value] of passwords) {
  if (!value) problems.push(`${name} is required`);
  else if (value.length < 24) problems.push(`${name} must be at least 24 characters`);
  else if (/dev-only/i.test(value)) problems.push(`${name} still has a dev-only value`);
}
if (problems.length) {
  console.error(`bootstrap-database: ${problems.join('; ')}`);
  process.exit(1);
}

const EXTENSIONS = ['vector', 'pg_trgm', 'ltree', 'citext', 'pgcrypto'];
const client = new pg.Client(adminUrl ? { connectionString: adminUrl } : {});
await client.connect();
try {
  const { rows } = await client.query('SELECT current_database() AS db');
  const db = rows[0].db;
  const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
  for (const ext of EXTENSIONS) await client.query(`CREATE EXTENSION IF NOT EXISTS ${ident(ext)}`);

  // CREATE/ALTER ROLE cannot take bind parameters: the password is quoted with the client's escapeLiteral, and the
  // role names and attributes are fixed strings in this file.
  async function role(name, password, attributes) {
    const exists = (await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [name])).rowCount > 0;
    await client.query(`${exists ? 'ALTER' : 'CREATE'} ROLE ${ident(name)} WITH LOGIN ${attributes} PASSWORD ${client.escapeLiteral(password)}`);
  }
  await role('migrator', migratorPassword, 'NOSUPERUSER NOBYPASSRLS');
  await role('app_user', appPassword, 'NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE');

  // Same grants as the local init script. On RDS the master user grants migrator the right to create schemas.
  await client.query(`GRANT ALL ON DATABASE ${ident(db)} TO migrator`);
  await client.query('GRANT ALL ON SCHEMA public TO migrator');
  await client.query(`GRANT CONNECT ON DATABASE ${ident(db)} TO app_user`);

  if (keycloakPassword) {
    await role('keycloak', keycloakPassword, 'NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE');
    const kc = await client.query("SELECT 1 FROM pg_database WHERE datname = 'keycloak'");
    // On RDS the master user must be a member of the owner role to create a database owned by it.
    await client.query('GRANT keycloak TO CURRENT_USER');
    if (kc.rowCount === 0) await client.query('CREATE DATABASE keycloak OWNER keycloak');
  }

  const check = await client.query("SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('migrator', 'app_user', 'keycloak') ORDER BY rolname");
  for (const r of check.rows) {
    if (r.rolsuper || r.rolbypassrls) throw new Error(`${r.rolname} must not be a superuser or bypass RLS`);
  }
  console.info(`bootstrap-database: ${db} ready (extensions ${EXTENSIONS.join(', ')}; roles migrator, app_user${keycloakPassword ? '; keycloak role and database' : ''})`);
} finally {
  await client.end();
}
