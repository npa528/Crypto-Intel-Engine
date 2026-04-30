ALTER TABLE onchain_detected_events
ADD COLUMN IF NOT EXISTS risk_level TEXT DEFAULT 'unknown',
ADD COLUMN IF NOT EXISTS signal_reason TEXT,
ADD COLUMN IF NOT EXISTS suggested_action TEXT;

CREATE INDEX IF NOT EXISTS idx_onchain_detected_events_score_created
  ON onchain_detected_events (score DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_onchain_detected_events_risk_level
  ON onchain_detected_events (risk_level, created_at DESC);