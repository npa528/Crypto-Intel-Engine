import { pool } from "../db/pool.js";

async function main(): Promise<void> {
  const result = await pool.query(`
    SELECT kind, external_key, poll_mode, is_enabled
    FROM sources
    ORDER BY external_key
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
