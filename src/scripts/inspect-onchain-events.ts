import { pool } from "../db/pool.js";

async function main(): Promise<void> {
  const result = await pool.query(`
  SELECT
    event_type,
    severity,
    score,
    confidence,
    title,
    summary,
    metric_value,
    risk_level,
    signal_reason,
    suggested_action,
    first_seen_at,
    last_seen_at
  FROM onchain_detected_events
  ORDER BY created_at DESC
  LIMIT 20
`);

  console.table(result.rows);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
