import "dotenv/config";
import express from "express";
import { pool } from "../db/pool.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";

const app = express();
const port = Number(process.env.PORT ?? 3000);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, "../../public");

app.use(express.json());
app.use(express.static(publicDir));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/events", async (req, res, next) => {
  try {
    const { severity, type, riskLevel } = req.query;

    let query = `
      SELECT
        id,
        chain,
        watched_address,
        event_type,
        severity,
        score,
        confidence,
        risk_level,
        title,
        summary,
        signal_reason,
        suggested_action,
        metric_value,
        evidence_json,
        ai_summary,
        first_seen_at,
        last_seen_at,
        created_at
      FROM onchain_detected_events
      WHERE 1=1
    `;

    const params: unknown[] = [];

    if (severity) {
      params.push(String(severity));
      query += ` AND severity = $${params.length}`;
    }

    if (type) {
      params.push(String(type));
      query += ` AND event_type = $${params.length}`;
    }

    if (riskLevel) {
      params.push(String(riskLevel));
      query += ` AND risk_level = $${params.length}`;
    }

    query += ` ORDER BY score DESC, created_at DESC LIMIT 50`;

    const result = await pool.query(query, params);

    res.json({
      count: result.rows.length,
      events: result.rows,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/events/high-risk", async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        chain,
        watched_address,
        event_type,
        severity,
        score,
        confidence,
        risk_level,
        title,
        summary,
        signal_reason,
        suggested_action,
        metric_value,
        evidence_json,
        ai_summary,
        first_seen_at,
        last_seen_at,
        created_at
      FROM onchain_detected_events
      WHERE risk_level IN ('high', 'critical')
         OR score >= 75
      ORDER BY score DESC, created_at DESC
      LIMIT 50
    `);

    res.json({
      count: result.rows.length,
      events: result.rows,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/events/:id/report", async (req, res, next) => {
  try {
    const result = await pool.query(
      `
      SELECT
        id,
        chain,
        watched_address,
        event_type,
        risk_level,
        score,
        title,
        summary,
        signal_reason,
        suggested_action,
        ai_summary,
        evidence_json -> 'counterpartySummary' AS counterparty_summary,
        first_seen_at,
        last_seen_at
      FROM onchain_detected_events
      WHERE id = $1
      LIMIT 1
      `,
      [req.params.id],
    );

    const event = result.rows[0];

    if (!event) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    res.json({ report: event });
  } catch (error) {
    next(error);
  }
});

app.get("/events/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      `
      SELECT
        id,
        chain,
        watched_address,
        event_type,
        severity,
        score,
        confidence,
        risk_level,
        title,
        summary,
        signal_reason,
        suggested_action,
        metric_value,
        evidence_json,
        ai_summary,
        first_seen_at,
        last_seen_at,
        created_at
      FROM onchain_detected_events
      WHERE id = $1
      LIMIT 1
      `,
      [req.params.id],
    );

    const event = result.rows[0];

    if (!event) {
      res.status(404).json({
        error: "Event not found",
      });
      return;
    }

    res.json({ event });
  } catch (error) {
    next(error);
  }
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(error);

    res.status(500).json({
      error: "Internal server error",
    });
  },
);

app.post("/watched-addresses", async (req, res, next) => {
  try {
    const { chain, address, label } = req.body;

    if (!chain || !address) {
      res.status(400).json({
        error: "chain and address are required",
      });
      return;
    }

    const result = await pool.query(
      `
      INSERT INTO watched_addresses (
        chain,
        address,
        label,
        is_enabled
      )
      VALUES ($1, LOWER($2), $3, true)
      ON CONFLICT (chain, address)
      DO UPDATE SET
        label = EXCLUDED.label,
        enabled = true
      RETURNING *
      `,
      [chain, address, label ?? null],
    );

    res.status(201).json({
      watchedAddress: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
});

app.get("/watched-addresses", async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        chain,
        address,
        label,
        is_enabled,
        last_seen_tx_hash,
        created_at,
        updated_at
      FROM watched_addresses
      ORDER BY created_at DESC
    `);

    res.json({
      count: result.rows.length,
      watchedAddresses: result.rows,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/candidates", async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        chain,
        address,
        score,
        status,
        reason,
        evidence_json,
        created_at,
        updated_at
      FROM candidate_addresses
      ORDER BY score DESC, created_at DESC
      LIMIT 100
    `);

    res.json({
      count: result.rows.length,
      candidates: result.rows,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/candidates/:id/watch", async (req, res, next) => {
  try {
    const candidateResult = await pool.query(
      `
      SELECT id, chain, address, reason
      FROM candidate_addresses
      WHERE id = $1
      LIMIT 1
      `,
      [req.params.id],
    );

    const candidate = candidateResult.rows[0];

    if (!candidate) {
      res.status(404).json({ error: "Candidate not found" });
      return;
    }

    const watchedResult = await pool.query(
      `
      INSERT INTO watched_addresses (
        chain,
        address,
        label,
        is_enabled
      )
      VALUES ($1, LOWER($2), $3, true)
      ON CONFLICT (chain, address)
      DO UPDATE SET
        is_enabled = true,
        label = EXCLUDED.label
      RETURNING *
      `,
      [candidate.chain, candidate.address, `Discovered: ${candidate.reason}`],
    );

    await pool.query(
      `
      UPDATE candidate_addresses
      SET status = 'watching',
          updated_at = now()
      WHERE id = $1
      `,
      [candidate.id],
    );

    res.status(201).json({
      candidate,
      watchedAddress: watchedResult.rows[0],
    });
  } catch (error) {
    next(error);
  }
});

app.post("/run-pipeline", (_req, res) => {
  exec("pnpm dev:pipeline", (error, stdout, stderr) => {
    console.log(stdout);
    console.error(stderr);
  });

  res.json({ status: "pipeline started" });
});

app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`);
});
