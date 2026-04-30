import "dotenv/config";
import { pool } from "../db/pool.js";
import { OnchainPoller } from "../modules/onchain/onchain.poller.js";

async function main(): Promise<void> {
  const poller = new OnchainPoller();

  await poller.pollAll();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
