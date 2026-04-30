import "dotenv/config";
import { pool } from "../db/pool.js";

async function main(): Promise<void> {
  const result = await pool.query("SELECT now() AS now");

  console.log("Connected to Neon.");
  console.log(result.rows[0]);
}

main()
  .catch((error) => {
    console.error("DB test failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
