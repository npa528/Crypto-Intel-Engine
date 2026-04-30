import { pool } from "../../db/pool.js";
import { BlockscoutClient } from "./blockscout.client.js";
import type { SupportedChain } from "./chains.js";
import {
  getEnabledWatchedAddresses,
  updateWatchedAddressCheckpoint,
  upsertOnchainTransaction,
} from "./onchain.repository.js";
import type { BlockscoutTransaction, WatchedAddress } from "./onchain.types.js";

export class OnchainPoller {
  constructor(private readonly blockscout = new BlockscoutClient()) {}

  async pollAll(): Promise<void> {
    const addresses = await getEnabledWatchedAddresses();

    console.log(`Found ${addresses.length} watched addresses`);

    for (const watched of addresses) {
      try {
        await this.pollWatchedAddress(watched);
      } catch (error) {
        console.error(
          `Failed polling ${watched.chain}:${watched.address}`,
          error,
        );
      }
    }
  }

  private async pollWatchedAddress(watched: WatchedAddress): Promise<void> {
    const chain = watched.chain as SupportedChain;

    console.log(
      `Polling ${chain}:${watched.address} (${watched.label ?? "unlabeled"})`,
    );

    const response = await this.blockscout.getAddressTransactions(
      chain,
      watched.address,
    );

    const transactions = response.items ?? [];

    const newTransactions = stopAtLastSeen(
      transactions,
      watched.last_seen_tx_hash,
    );

    const dbClient = await pool.connect();

    try {
      await dbClient.query("BEGIN");

      for (const tx of newTransactions) {
        await upsertOnchainTransaction(dbClient, {
          chain,
          watchedAddress: watched.address,
          direction: getDirection(watched.address, tx),
          tx,
        });
      }

      await updateWatchedAddressCheckpoint(
        dbClient,
        watched.id,
        transactions[0]?.hash ?? null,
      );

      await dbClient.query("COMMIT");

      console.log(
        `Done ${watched.label ?? watched.address}: ${newTransactions.length} new txs`,
      );
    } catch (error) {
      await dbClient.query("ROLLBACK");
      throw error;
    } finally {
      dbClient.release();
    }
  }
}

function stopAtLastSeen(
  transactions: BlockscoutTransaction[],
  lastSeenHash: string | null,
): BlockscoutTransaction[] {
  if (!lastSeenHash) return transactions;

  const index = transactions.findIndex((tx) => tx.hash === lastSeenHash);

  if (index === -1) return transactions;

  return transactions.slice(0, index);
}

function getDirection(
  watchedAddress: string,
  tx: BlockscoutTransaction,
): "in" | "out" | "self" | "unknown" {
  const watched = watchedAddress.toLowerCase();
  const from = tx.from?.hash?.toLowerCase();
  const to = tx.to?.hash?.toLowerCase();

  if (from === watched && to === watched) return "self";
  if (from === watched) return "out";
  if (to === watched) return "in";

  return "unknown";
}
