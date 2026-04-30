import "dotenv/config";
import { pool } from "../db/pool.js";

const AUTO_PROMOTE_SCORE = 75;

async function main(): Promise<void> {
  const result = await pool.query(
    `
    SELECT id, chain, address, reason, score
    FROM candidate_addresses
    WHERE status = 'candidate'
      AND score >= $1
    ORDER BY score DESC
    LIMIT 20
  `,
    [AUTO_PROMOTE_SCORE],
  );

  console.log(`Found ${result.rows.length} candidates to auto-promote`);

  for (const candidate of result.rows) {
    const watched = await pool.query(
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
        is_enabled = true
      RETURNING *
      `,
      [
        candidate.chain,
        candidate.address,
        `Auto-discovered: ${candidate.reason}`,
      ],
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

    console.log(`Auto-promoted ${candidate.address} score=${candidate.score}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
