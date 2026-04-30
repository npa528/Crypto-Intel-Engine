import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

async function main(): Promise<void> {
  const relativeFile = process.argv[2];

  if (!relativeFile) {
    throw new Error("Usage: tsx src/scripts/run-sql.ts sql/001_init.sql");
  }

  const filePath = path.resolve(relativeFile);
  const sql = await fs.readFile(filePath, "utf8");

  console.log(`Running SQL file: ${filePath}`);

  const result = await pool.query(sql);

  if (result.rows?.length) {
    console.table(result.rows);
  } else {
    console.log("No rows returned.");
  }
}

main()
  .catch((error) => {
    console.error("Failed running SQL:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
