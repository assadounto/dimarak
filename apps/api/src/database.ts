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
CREATE TABLE IF NOT EXISTS team_members (
  id text PRIMARY KEY, draft jsonb NOT NULL, published jsonb,
  revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS portfolio_projects (
  slug text PRIMARY KEY, draft jsonb NOT NULL, published jsonb,
  revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO portfolio_projects(slug,draft,published)
SELECT slug, content, content FROM (VALUES
  ('xonbay', '{
  "name": "Xonbay",
  "category": "Commerce · Web & app",
  "url": "https://xonbay.com/",
  "summary": "We built Xonbay’s website and app for the Ghanaian marketplace. Shoppers can discover local shops and products, and businesses can put their catalogue online.",
  "challenge": "A shopper might start with a product, a category or a seller they already know. How can each route lead to the right listing while keeping the seller visible?",
  "solution": "Search and categories lead to a product page with photography, options and a link to the seller’s shop. On a phone, the product image comes first and the details follow in a single column.",
  "image": "xonbay"
}'::jsonb),
  ('homeland-fund', '{
  "name": "Homeland.Fund",
  "category": "Diaspora · Platform concept",
  "url": "https://homeland.fund/",
  "summary": "We built Homeland.Fund to explore how people living abroad could participate in local development back home.",
  "challenge": "Visitors from different countries need a clear way to understand the idea, find their homeland and explore information in a language they use.",
  "solution": "The homepage introduces the mission, then invites visitors to choose a country. Language choices and a guide to how the platform works help people explore the concept before signing up.",
  "image": "homeland"
}'::jsonb)
) AS initial(slug,content) ON CONFLICT(slug) DO NOTHING;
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
CREATE TABLE IF NOT EXISTS project_drafts (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id uuid NOT NULL, content jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(account_id,id)
);
ALTER TABLE website_enquiries ADD COLUMN IF NOT EXISTS planner_account text REFERENCES accounts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS planner_enquiries ON website_enquiries(planner_account,created_at DESC) WHERE planner_account IS NOT NULL;

CREATE TABLE IF NOT EXISTS client_projects (
  enquiry uuid PRIMARY KEY REFERENCES website_enquiries(id),
  title text NOT NULL, assignee text REFERENCES accounts(id) ON DELETE SET NULL,
  followup date, revision integer NOT NULL DEFAULT 0,
  updated timestamptz NOT NULL DEFAULT now(),
  invitation text UNIQUE, expires timestamptz
);
CREATE TABLE IF NOT EXISTS project_records (
  id uuid PRIMARY KEY, enquiry uuid NOT NULL REFERENCES client_projects(enquiry),
  kind text NOT NULL CHECK(kind IN ('quote','invoice','milestone','message','note','file','event')),
  body text NOT NULL, state text NOT NULL DEFAULT '', due date,
  amount bigint, currency text, payment_ref text UNIQUE, method text, reported text, receipt text, paid_at timestamptz,
  creator text NOT NULL REFERENCES accounts(id), author text NOT NULL,
  created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_history ON project_records(enquiry,created);
CREATE UNIQUE INDEX IF NOT EXISTS current_project_quote ON project_records(enquiry)
 WHERE kind='quote' AND state IN ('Pending','Approved');
CREATE UNIQUE INDEX IF NOT EXISTS confirmed_receipt ON project_records(method,lower(receipt)) WHERE state='Paid';
CREATE TABLE IF NOT EXISTS client_payment_methods (
  id uuid PRIMARY KEY, kind text NOT NULL, label text NOT NULL, recipient text NOT NULL,
  destination text NOT NULL, currency text NOT NULL, enabled boolean NOT NULL,
  updated_by text NOT NULL REFERENCES accounts(id), updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS project_preferences (
  account text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  inbox boolean NOT NULL, email boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS project_sender (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  sender text NOT NULL, secret text NOT NULL, updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS project_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  enquiry uuid NOT NULL REFERENCES website_enquiries(id), internal boolean NOT NULL,
  label text NOT NULL, dedupe text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
  seen boolean NOT NULL DEFAULT false, visible boolean NOT NULL, delivery text NOT NULL,
  attempts integer NOT NULL DEFAULT 0, retry timestamptz NOT NULL DEFAULT now(), UNIQUE(account,dedupe)
);
CREATE INDEX IF NOT EXISTS project_alert_inbox ON project_alerts(account,created DESC) WHERE visible;
CREATE INDEX IF NOT EXISTS project_alert_delivery ON project_alerts(retry) WHERE delivery='queued';
CREATE TABLE IF NOT EXISTS project_tasks (
  id uuid PRIMARY KEY, enquiry uuid NOT NULL REFERENCES client_projects(enquiry), title text NOT NULL,
  assignee text REFERENCES accounts(id) ON DELETE SET NULL, due date NOT NULL,
  state text NOT NULL CHECK(state IN ('Planned','In progress','Done')), created timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_by_project ON project_tasks(enquiry,due);
CREATE TABLE IF NOT EXISTS project_expenses (
  id uuid PRIMARY KEY, booked date NOT NULL, category text NOT NULL, description text NOT NULL,
  currency text NOT NULL, amount bigint NOT NULL CHECK(amount>0), creator text NOT NULL REFERENCES accounts(id),
  created timestamptz DEFAULT now(), voided timestamptz, voided_by text REFERENCES accounts(id)
);
CREATE INDEX IF NOT EXISTS expenses_by_date ON project_expenses(booked);
ALTER TABLE client_projects ADD COLUMN IF NOT EXISTS pipeline text;
CREATE TABLE IF NOT EXISTS client_profiles (
  email text PRIMARY KEY, contact text NOT NULL, notes text NOT NULL, revision integer NOT NULL DEFAULT 1,
  updated_by text NOT NULL REFERENCES accounts(id), updated timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_lookup ON website_enquiries(lower(email));
CREATE TABLE IF NOT EXISTS checkout_keys (
  version text PRIMARY KEY, secret text, enabled boolean NOT NULL, actor text NOT NULL REFERENCES accounts(id),
  currency text NOT NULL, updated timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS checkout_attempts (
  ref text PRIMARY KEY, invoice uuid NOT NULL REFERENCES project_records(id), enquiry uuid NOT NULL REFERENCES client_projects(enquiry),
  version text NOT NULL REFERENCES checkout_keys(version), account text NOT NULL REFERENCES accounts(id), email text NOT NULL,
  amount bigint NOT NULL, currency text NOT NULL, url text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
  checked timestamptz, state text NOT NULL DEFAULT 'open'
);
CREATE UNIQUE INDEX IF NOT EXISTS open_checkout ON checkout_attempts(invoice) WHERE state='open';
CREATE INDEX IF NOT EXISTS checkout_checks ON checkout_attempts(checked) WHERE state='open';
ALTER TABLE project_drafts ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS project_files (
  record uuid PRIMARY KEY REFERENCES project_records(id) ON DELETE CASCADE, content bytea NOT NULL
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
CREATE TABLE IF NOT EXISTS tickets (
 enquiry uuid PRIMARY KEY REFERENCES client_projects(enquiry), priority text NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), enquiry uuid NOT NULL REFERENCES client_projects(enquiry),
 client text NOT NULL REFERENCES accounts(id), creator text NOT NULL REFERENCES accounts(id),
 label text NOT NULL, amount bigint NOT NULL CHECK(amount>0), currency text NOT NULL,
 months integer NOT NULL CHECK(months IN (1,12)), start_day date NOT NULL, next_due date NOT NULL,
 state text NOT NULL DEFAULT 'Proposed', accepted timestamptz, cancelled timestamptz
);
CREATE INDEX IF NOT EXISTS renewals ON subscriptions(next_due) WHERE state='Active';
ALTER TABLE project_records ADD COLUMN IF NOT EXISTS subscription uuid REFERENCES subscriptions(id);
CREATE UNIQUE INDEX IF NOT EXISTS cycle_invoice ON project_records(subscription,due) WHERE subscription IS NOT NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device text NOT NULL DEFAULT 'Unknown device';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS public_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE TABLE IF NOT EXISTS signins(account text REFERENCES accounts(id) ON DELETE CASCADE, device text NOT NULL, created timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS recent_signins ON signins(account,created DESC);
ALTER TABLE project_alerts ALTER COLUMN enquiry DROP NOT NULL;
CREATE TABLE IF NOT EXISTS workflow_rules (name text PRIMARY KEY, enabled boolean NOT NULL);
INSERT INTO workflow_rules VALUES ('welcome',false),('kickoff',false),('reminders',true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS company_staff (
 account text PRIMARY KEY REFERENCES accounts(id), department text NOT NULL, job text NOT NULL,
 support boolean NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS company_tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), assignee text NOT NULL REFERENCES accounts(id),
 creator text NOT NULL REFERENCES accounts(id), title text NOT NULL, details text NOT NULL,
 due date NOT NULL, state text NOT NULL DEFAULT 'Planned', updated timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_work ON company_tasks(assignee,due);
CREATE INDEX IF NOT EXISTS staff_projects ON client_projects(assignee);
CREATE INDEX IF NOT EXISTS staff_delivery ON project_tasks(assignee,due);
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
