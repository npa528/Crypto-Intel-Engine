# Project State — Crypto Intel Engine

## Overview

This project is a crypto intelligence engine that analyzes on-chain activity to detect meaningful signals, enrich them, and surface actionable insights.

The system evolves watched wallets → events → enriched intelligence → new candidate wallets → expanded monitoring.

---

## Current Architecture

### Pipeline

poll → detect → enrich counterparties → summarize → discover candidates → auto-promote

### Components

#### 1. Polling

- Fetches transactions from Blockscout
- Stores in `raw_onchain_transactions`

#### 2. Detection

Generates events in `onchain_detected_events`

Current event types:

- large_outflow
- activity_spike (recent window)
- dormant_activation
- burst_activity
- cumulative_outflow
- new_counterparties
- fresh_wallet_funding

#### 3. Intelligence Layer

Each event includes:

- severity
- confidence
- score (0–100)
- risk_level (low / medium / high / critical)
- signal_reason
- suggested_action

#### 4. Counterparty Enrichment

For sampled addresses:

- contract detection
- tx count
- balance
- activity classification:
  - fresh_or_low
  - normal
  - high

Also produces:

- `counterpartySummary`

#### 5. AI Summarization

- Uses OpenAI (`gpt-4o-mini`)
- Produces structured intelligence notes

#### 6. Candidate Discovery

- Extracts potential wallets from enriched events
- Scores candidates
- Stores in `candidate_addresses`

#### 7. Auto-Promotion

- Promotes candidates → watched wallets based on score threshold

#### 8. API (Express)

Endpoints:

- `/events`
- `/events/high-risk`
- `/events/:id`
- `/events/:id/report`
- `/candidates`
- `/candidates/:id/watch`
- `/watched-addresses`
- `/run-pipeline`

#### 9. Dashboard

- Simple HTML UI
- Shows:
  - high-risk events
  - AI summaries
  - candidate wallets
  - promote-to-watch button
  - run pipeline button

---

## Database Tables

- `watched_addresses`
- `raw_onchain_transactions`
- `onchain_detected_events`
- `candidate_addresses`

---

## Current Capabilities

- Detects meaningful on-chain patterns
- Produces structured intelligence (not just raw data)
- Expands monitoring network automatically
- Provides usable UI + API
- Semi-autonomous discovery loop

---

## Known Limitations

- No labeling of known entities (exchanges, protocols)
- No clustering of wallets
- No multi-hop transaction tracking
- No persistence of historical trends
- Limited scoring sophistication
- UI is basic

---

## Next Planned Improvements

### Intelligence

- Better scoring model
- Risk propagation across wallet graph
- Event correlation

### Detection

- Exchange-like behavior detection
- Wallet draining patterns
- Multi-hop tracking

### Discovery

- Improve candidate scoring
- Reduce duplicates / noise
- Add reputation tracking

### System

- Background worker instead of manual pipeline
- Scheduling (cron)
- Better error handling

### UI

- Wallet detail page
- Event timeline
- Graph visualization

---

## Long-Term Vision

A semi-autonomous crypto intelligence system that:

- discovers wallets without manual input
- detects meaningful signals in real-time
- prioritizes high-value insights
- maps relationships between wallets
- supports investigation and decision-making
