import "dotenv/config";
import { pool } from "../db/pool.js";
import { BLOCKSCOUT_BASE_URLS } from "../modules/onchain/chains.js";
import type { SupportedChain } from "../modules/onchain/chains.js";

interface EventRow {
  id: string;
  chain: SupportedChain;
  event_type: string;
  evidence_json: {
    sampleAddresses?: string[];
    sampleRecipients?: string[];
    destinationAddress?: string;
    counterpartyEnrichment?: unknown;
  };
}

interface CounterpartyEnrichment {
  address: string;
  isContract: boolean;
  txCount: number | null;
  nativeBalanceWei: string | null;
  nativeBalanceEth: number | null;
  activityLevel: "fresh_or_low" | "normal" | "high" | "unknown";
}

async function main(): Promise<void> {
  const result = await pool.query<EventRow>(`
  SELECT id, chain, event_type, evidence_json
  FROM onchain_detected_events
  WHERE (
      evidence_json ? 'sampleAddresses'
      OR evidence_json ? 'sampleRecipients'
      OR evidence_json ? 'destinationAddress'
    )
    AND NOT (evidence_json ? 'counterpartyEnrichment')
  ORDER BY score DESC, created_at DESC
  LIMIT 10
`);

  console.log(`Found ${result.rows.length} events to enrich`);

  for (const event of result.rows) {
    const addresses = [
      ...(event.evidence_json.sampleAddresses ?? []),
      ...(event.evidence_json.sampleRecipients ?? []),
      ...(event.evidence_json.destinationAddress
        ? [event.evidence_json.destinationAddress]
        : []),
    ];

    const enrichments: CounterpartyEnrichment[] = [];

    for (const address of addresses) {
      try {
        const enrichment = await enrichAddress(event.chain, address);
        enrichments.push(enrichment);

        console.log(
          `${address}: contract=${enrichment.isContract}, txCount=${enrichment.txCount}, balanceEth=${enrichment.nativeBalanceEth}`,
        );
      } catch (error) {
        console.error(`Failed enriching ${address}`, error);
      }
    }

    const counterpartySummary = summarizeCounterparties(enrichments);

    const enrichedEvidence = {
      ...event.evidence_json,
      counterpartyEnrichment: enrichments,
      counterpartySummary,
    };

    await pool.query(
      `
      UPDATE onchain_detected_events
      SET evidence_json = $1
      WHERE id = $2
      `,
      [JSON.stringify(enrichedEvidence), event.id],
    );

    console.log(`Enriched event ${event.id}`);
  }
}

async function enrichAddress(
  chain: SupportedChain,
  address: string,
): Promise<CounterpartyEnrichment> {
  const [isContract, counters, addressInfo] = await Promise.all([
    isContractAddress(chain, address),
    getAddressCounters(chain, address),
    getAddressInfo(chain, address),
  ]);

  const txCount = parseNullableNumber(
    counters?.transactions_count ??
      counters?.transaction_count ??
      counters?.transactionsCount,
  );

  const nativeBalanceWei =
    addressInfo?.coin_balance ??
    addressInfo?.native_coin_balance ??
    addressInfo?.balance ??
    null;

  const nativeBalanceEth = nativeBalanceWei
    ? Number(BigInt(nativeBalanceWei)) / 1e18
    : null;

  return {
    address: "...",
    isContract: true / false,
    activityLevel: "fresh_or_low" | "medium" | "high",
    txCount: number,
    nativeBalanceEth: number,
  };
}

async function getAddressInfo(
  chain: SupportedChain,
  address: string,
): Promise<Record<string, any> | null> {
  const baseUrl = BLOCKSCOUT_BASE_URLS[chain];
  const url = new URL(`${baseUrl}/addresses/${address}`);

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) return null;

  return response.json() as Promise<Record<string, any>>;
}

async function getAddressCounters(
  chain: SupportedChain,
  address: string,
): Promise<Record<string, any> | null> {
  const baseUrl = BLOCKSCOUT_BASE_URLS[chain];
  const url = new URL(`${baseUrl}/addresses/${address}/counters`);

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) return null;

  return response.json() as Promise<Record<string, any>>;
}

async function isContractAddress(
  chain: SupportedChain,
  address: string,
): Promise<boolean> {
  const baseUrl = BLOCKSCOUT_BASE_URLS[chain];

  const response = await fetch(`${baseUrl}/api/eth-rpc`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "eth_getCode",
      params: [address, "latest"],
      id: 1,
    }),
  });

  if (!response.ok) return false;

  const json = (await response.json()) as { result?: string };

  return Boolean(json.result && json.result !== "0x");
}

function parseNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

function getActivityLevel(
  txCount: number | null,
): "fresh_or_low" | "normal" | "high" | "unknown" {
  if (txCount === null) return "unknown";
  if (txCount <= 5) return "fresh_or_low";
  if (txCount >= 100) return "high";
  return "normal";
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

function summarizeCounterparties(enrichments: CounterpartyEnrichment[]) {
  const contracts = enrichments.filter((item) => item.isContract).length;
  const highActivity = enrichments.filter(
    (item) => item.activityLevel === "high",
  ).length;
  const freshOrLow = enrichments.filter(
    (item) => item.activityLevel === "fresh_or_low",
  ).length;
  const normal = enrichments.filter(
    (item) => item.activityLevel === "normal",
  ).length;

  return {
    sampled: enrichments.length,
    contracts,
    highActivity,
    freshOrLow,
    normal,
    interpretation:
      freshOrLow >= 3
        ? "Several counterparties have little or no transaction history, which may indicate newly created wallets or low-usage recipients."
        : highActivity >= 3
          ? "Several counterparties are high-activity wallets, which may indicate exchanges, services, bots, or operational wallets."
          : "Counterparty activity appears mixed based on the sampled addresses.",
  };
}
