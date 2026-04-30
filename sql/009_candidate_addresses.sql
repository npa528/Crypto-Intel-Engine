CREATE TABLE IF NOT EXISTS candidate_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  discovered_from_event_id UUID REFERENCES onchain_detected_events(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  score NUMERIC(6,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'candidate',
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(chain, address)
);

CREATE INDEX IF NOT EXISTS idx_candidate_addresses_score
  ON candidate_addresses (score DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_candidate_addresses_status
  ON candidate_addresses (status, score DESC);