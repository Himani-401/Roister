CREATE TABLE IF NOT EXISTS campaigns (
  id text PRIMARY KEY,
  name text NOT NULL,
  metadata jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campaign_leads (
  campaign_id text NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  ordinal integer NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (campaign_id, ordinal)
);

CREATE INDEX IF NOT EXISTS campaign_leads_campaign_idx ON campaign_leads(campaign_id, ordinal);
