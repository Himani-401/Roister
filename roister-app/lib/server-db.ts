import { neon } from "@neondatabase/serverless";

export async function getDatabase() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return null;

  const sql = neon(connectionString);
  await sql`CREATE TABLE IF NOT EXISTS campaigns (
    id text PRIMARY KEY,
    name text NOT NULL,
    metadata jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS campaign_leads (
    campaign_id text NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    ordinal integer NOT NULL,
    payload jsonb NOT NULL,
    PRIMARY KEY (campaign_id, ordinal)
  )`;
  await sql`CREATE INDEX IF NOT EXISTS campaign_leads_campaign_idx ON campaign_leads(campaign_id, ordinal)`;
  return sql;
}
