import "dotenv/config";
import { pool } from "../db/pool.js";
import { OnchainSummarizer } from "../modules/onchain/onchain.summarizer.js";

async function main(): Promise<void> {
  const summarizer = new OnchainSummarizer();

  await summarizer.run();

  console.log("Summaries generated.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
