import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface Queryable {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
}
export interface Database extends Queryable {
  transaction<T>(work: (db: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const schema = `
CREATE TABLE IF NOT EXISTS website_enquiries (
  id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL, company text NOT NULL,
  topic text NOT NULL, description text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'New' CHECK(status IN ('New','In progress','Closed'))
);
CREATE INDEX IF NOT EXISTS website_enquiries_recent ON website_enquiries(created_at DESC);
CREATE TABLE IF NOT EXISTS accounts (
  id text PRIMARY KEY, issuer text NOT NULL, subject text NOT NULL,
  email text NOT NULL, name text NOT NULL, password_hash text,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(issuer, subject)
);
CREATE UNIQUE INDEX IF NOT EXISTS local_account_email ON accounts(lower(email)) WHERE issuer = 'local';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS platform_role text NOT NULL DEFAULT 'user'
  CHECK (platform_role IN ('user','admin','owner'));
CREATE UNIQUE INDEX IF NOT EXISTS one_platform_owner ON accounts(platform_role) WHERE platform_role='owner';
CREATE TABLE IF NOT EXISTS platform_bootstrap (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  issuer text NOT NULL, email text NOT NULL
);
CREATE TABLE IF NOT EXISTS platform_audit (
  id bigserial PRIMARY KEY, actor_id text NOT NULL REFERENCES accounts(id),
  target_id text NOT NULL REFERENCES accounts(id), action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS workspaces (
  id text PRIMARY KEY, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS memberships (
  workspace_id text NOT NULL REFERENCES workspaces(id), account_id text NOT NULL REFERENCES accounts(id),
  role text NOT NULL CHECK (role IN ('owner','member')), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,account_id)
);
CREATE INDEX IF NOT EXISTS memberships_account ON memberships(account_id);
CREATE TABLE IF NOT EXISTS applications (
  workspace_id text NOT NULL REFERENCES workspaces(id), slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,slug)
);
CREATE TABLE IF NOT EXISTS sessions (
  digest text PRIMARY KEY, account_id text NOT NULL REFERENCES accounts(id),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS app_launches (
  digest text PRIMARY KEY, session_digest text NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id), app_slug text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS app_grants (
  digest text PRIMARY KEY, session_digest text NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id), app_slug text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS oidc_flows (
  state text PRIMARY KEY, verifier text NOT NULL, nonce text NOT NULL,
  return_path text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS invitations (
  digest text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id),
  email text NOT NULL, created_by text NOT NULL REFERENCES accounts(id),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz
);
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member' CHECK (role IN ('member','owner'));
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS access_role text;
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS projects jsonb NOT NULL DEFAULT '[]';
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS access_role text;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS projects jsonb NOT NULL DEFAULT '[]';
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS billing_email text;
CREATE TABLE IF NOT EXISTS workspace_roles(
 workspace_id text NOT NULL REFERENCES workspaces(id),id text NOT NULL,name text NOT NULL,permissions jsonb NOT NULL,
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,name)
);
CREATE TABLE IF NOT EXISTS activity (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id),
  label text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
`;

export async function openDatabase(): Promise<Database> {
  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const db: Database = {
      query: async <T extends Record<string, unknown>>(
        sql: string,
        params?: unknown[],
      ) => (await pool.query<T>(sql, params)).rows,
      async transaction<T>(work: (db: Queryable) => Promise<T>) {
        const connection = await pool.connect();
        try {
          await connection.query("BEGIN");
          const result = await work({
            query: async <R extends Record<string, unknown>>(
              sql: string,
              params?: unknown[],
            ) => (await connection.query<R>(sql, params)).rows,
          });
          await connection.query("COMMIT");
          return result;
        } catch (error) {
          await connection.query("ROLLBACK");
          throw error;
        } finally {
          connection.release();
        }
      },
      close: () => pool.end(),
    };
    await pool.query(schema);
    return db;
  }

  const directory = process.env.DEMO_DATABASE || "./data/platform";
  if (!directory.startsWith("memory://"))
    mkdirSync(dirname(resolve(directory)), { recursive: true });
  const pg = new PGlite(directory);
  await pg.waitReady;
  await pg.exec(schema);
  return {
    query: async <T extends Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ) => (await pg.query<T>(sql, params)).rows,
    transaction: <T>(work: (db: Queryable) => Promise<T>) =>
      pg.transaction((tx) =>
        work({
          query: async <R extends Record<string, unknown>>(
            sql: string,
            params?: unknown[],
          ) => (await tx.query<R>(sql, params)).rows,
        }),
      ),
    close: () => pg.close(),
  };
}
