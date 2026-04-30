CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL,
  external_key TEXT NOT NULL,
  poll_mode TEXT NOT NULL DEFAULT 'new',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_cursor TEXT,
  last_polled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(kind, external_key, poll_mode)
);

CREATE TABLE raw_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform TEXT NOT NULL DEFAULT 'reddit',
  platform_post_id TEXT NOT NULL,
  subreddit TEXT NOT NULL,
  author_name TEXT,
  title TEXT NOT NULL,
  body TEXT,
  url TEXT,
  permalink TEXT,
  created_at_platform TIMESTAMPTZ NOT NULL,
  score INTEGER DEFAULT 0,
  comment_count INTEGER DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_hash TEXT NOT NULL,
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(platform, platform_post_id)
);

CREATE TABLE raw_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform TEXT NOT NULL DEFAULT 'reddit',
  platform_comment_id TEXT NOT NULL,
  platform_post_id TEXT NOT NULL,
  subreddit TEXT NOT NULL,
  author_name TEXT,
  body TEXT NOT NULL,
  permalink TEXT,
  created_at_platform TIMESTAMPTZ NOT NULL,
  score INTEGER DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_hash TEXT NOT NULL,
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(platform, platform_comment_id)
);

CREATE TABLE candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL,
  source_id UUID NOT NULL,
  category_hint TEXT NOT NULL,
  trigger_reason TEXT NOT NULL,
  confidence NUMERIC(5, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE clusters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cluster_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  first_seen_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL,
  item_count INTEGER NOT NULL DEFAULT 0,
  momentum_score NUMERIC(8, 2) NOT NULL DEFAULT 0,
  confidence_score NUMERIC(5, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cluster_items (
  cluster_id UUID NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  item_id UUID NOT NULL,
  weight NUMERIC(6, 2) NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(cluster_id, item_type, item_id)
);

CREATE TABLE events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'low',
  confidence NUMERIC(5, 2) NOT NULL DEFAULT 0,
  momentum_score NUMERIC(8, 2) NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE event_sources (
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  item_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(event_id, item_type, item_id)
);

CREATE INDEX idx_raw_posts_subreddit_created
  ON raw_posts (subreddit, created_at_platform DESC);

CREATE INDEX idx_raw_comments_post
  ON raw_comments (platform_post_id);

CREATE INDEX idx_candidates_category
  ON candidates (category_hint, created_at DESC);

CREATE INDEX idx_clusters_status
  ON clusters (status, updated_at DESC);

CREATE INDEX idx_events_type_severity
  ON events (type, severity, created_at DESC);