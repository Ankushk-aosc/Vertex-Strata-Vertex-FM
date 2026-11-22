-- Runs once, when the local Postgres volume is first created.
-- Extensions required by the schema (docs/06-database/SCHEMA.sql) and the two application roles.
-- Passwords are DUMMY local-only values matching .env.example.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS ltree;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- migrator owns the schema objects and runs migrations (VX-002).
CREATE ROLE migrator LOGIN PASSWORD 'dev-only-migrator-password';
GRANT ALL ON DATABASE vertex TO migrator;
GRANT ALL ON SCHEMA public TO migrator;

-- app_user is what the API connects as. It must never bypass row-level security (ADR-002).
CREATE ROLE app_user LOGIN PASSWORD 'dev-only-app-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE vertex TO app_user;
