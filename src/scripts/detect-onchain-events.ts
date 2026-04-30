import "dotenv/config";
import { pool } from "../db/pool.js";
import { OnchainDetector } from "../modules/onchain/onchain.detector.js";

async function main(): Promise<void> {
  const detector = new OnchainDetector();

  await detector.detectRecentEvents();

  console.log("On-chain event detection completed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
