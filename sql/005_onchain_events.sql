CREATE TABLE onchain_detected_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chain TEXT NOT NULL,
  watched_address TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'low',
  confidence NUMERIC(5, 2) NOT NULL DEFAULT 0,
  metric_value NUMERIC,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(chain, watched_address, event_type, first_seen_at, last_seen_at)
);

CREATE INDEX idx_onchain_detected_events_address_created
  ON onchain_detected_events (watched_address, created_at DESC);

CREATE INDEX idx_onchain_detected_events_type_severity
  ON onchain_detected_events (event_type, severity, created_at DESC);