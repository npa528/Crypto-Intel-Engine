import type { PoolClient } from "pg";
import { pool } from "../../db/pool.js";
import type { WatchedAddress, BlockscoutTransaction } from "./onchain.types.js";

export async function getEnabledWatchedAddresses(): Promise<WatchedAddress[]> {
  const result = await pool.query<WatchedAddress>(`
    SELECT id, chain, address, label, category, last_seen_tx_hash
    FROM watched_addresses
    WHERE is_enabled = TRUE
    ORDER BY created_at ASC
  `);

  return result.rows;
}

export async function upsertOnchainTransaction(
  client: PoolClient,
  args: {
    chain: string;
    watchedAddress: string;
    direction: "in" | "out" | "self" | "unknown";
    tx: BlockscoutTransaction;
  },
): Promise<void> {
  const fromAddress = args.tx.from?.hash?.toLowerCase() ?? null;
  const toAddress = args.tx.to?.hash?.toLowerCase() ?? null;

  await client.query(
    `
    INSERT INTO raw_onchain_transactions (
      chain,
      tx_hash,
      watched_address,
      direction,
      from_address,
      to_address,
      value_wei,
      block_number,
      timestamp_platform,
      raw_json
    )
    VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10
    )
    ON CONFLICT (chain, tx_hash, watched_address)
    DO NOTHING
    `,
    [
      args.chain,
      args.tx.hash,
      args.watchedAddress.toLowerCase(),
      args.direction,
      fromAddress,
      toAddress,
      args.tx.value ?? null,
      args.tx.block_number ?? null,
      args.tx.timestamp ? new Date(args.tx.timestamp) : null,
      JSON.stringify(args.tx),
    ],
  );
}

export async function updateWatchedAddressCheckpoint(
  client: PoolClient,
  watchedAddressId: string,
  lastSeenTxHash: string | null,
): Promise<void> {
  await client.query(
    `
    UPDATE watched_addresses
    SET last_seen_tx_hash = COALESCE($2, last_seen_tx_hash),
        last_checked_at = now()
    WHERE id = $1
    `,
    [watchedAddressId, lastSeenTxHash],
  );
}
