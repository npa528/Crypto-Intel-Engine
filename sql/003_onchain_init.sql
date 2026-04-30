CREATE TABLE watched_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  label TEXT,
  category TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_tx_hash TEXT,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(chain, address)
);

CREATE TABLE raw_onchain_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  watched_address TEXT NOT NULL,
  direction TEXT,
  from_address TEXT,
  to_address TEXT,
  value_wei NUMERIC,
  block_number BIGINT,
  timestamp_platform TIMESTAMPTZ,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(chain, tx_hash, watched_address)
);

CREATE INDEX idx_raw_onchain_watched_inserted
  ON raw_onchain_transactions (watched_address, inserted_at DESC);

CREATE INDEX idx_raw_onchain_chain_tx
  ON raw_onchain_transactions (chain, tx_hash);