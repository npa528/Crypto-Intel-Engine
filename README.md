# Crypto Intel Engine

A semi-autonomous on-chain intelligence system that detects, enriches, and analyzes blockchain activity to surface meaningful insights.

---

## 🚀 What It Does

This engine monitors blockchain transactions and transforms raw data into structured intelligence:

- Detects significant on-chain events
- Scores and classifies risk
- Enriches counterparties (activity, balance, contract detection)
- Generates AI-powered summaries
- Discovers new wallets automatically
- Expands monitoring network over time

---

## 🧠 Core Idea

Instead of manually tracking wallets, the system:
watch wallets → detect events → analyze counterparties → discover new wallets → repeat

---

## ⚙️ Tech Stack

- Node.js (TypeScript)
- Express (API)
- PostgreSQL
- OpenAI (AI summaries)
- Blockscout (on-chain data)

---

## 🏗 Architecture

### Pipeline

poll → detect → enrich → summarize → discover → auto-promote

### Key Modules

- **Polling** — fetch transactions from Blockscout
- **Detection** — identify patterns (outflows, spikes, etc.)
- **Enrichment** — analyze counterparties
- **Summarization** — generate AI insights
- **Discovery** — identify new wallets
- **Auto-promotion** — expand monitoring automatically

---

## 📊 Event Types

- Large outflows
- Activity spikes
- Dormant wallet activation
- Burst activity
- Cumulative outflow
- New counterparties
- Fresh wallet funding

---

## 📡 API

### Events

- `GET /events`
- `GET /events/high-risk`
- `GET /events/:id`
- `GET /events/:id/report`

### Candidates

- `GET /candidates`
- `POST /candidates/:id/watch`

### Watched Addresses

- `GET /watched-addresses`
- `POST /watched-addresses`

### Pipeline

- `POST /run-pipeline`

---

## 🖥 Dashboard

Simple UI available at:
http://localhost:3000

Features:

- View high-risk events
- See AI summaries
- Inspect candidate wallets
- Promote wallets to watched
- Run pipeline manually

---

## ▶️ Running the Project

### 1. Install
This project uses pnpm 10.33.0, as specified in package.json.

pnpm install

### 2. Configure environment

Create `.env`:
DATABASE_URL=your_postgres_connection
OPENAI_API_KEY=your_key

### 3. Initialize DB

pnpm db:init
pnpm db:seed

### 4. Run API

pnpm dev:api

### 5. Run pipeline

pnpm dev:pipeline

---

## 🔁 Typical Workflow

1. Run pipeline
2. View events in dashboard
3. Inspect candidate wallets
4. Promote interesting ones
5. Repeat

---

## 🧩 Future Work

- Wallet clustering
- Entity labeling (exchanges, protocols)
- Graph visualization
- Real-time processing
- Advanced risk scoring
- Alerting system

---

## ⚠️ Disclaimer

This project is for research and experimentation purposes.  
It does not provide financial advice.
