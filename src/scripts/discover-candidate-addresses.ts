import "dotenv/config";
import { pool } from "../db/pool.js";

interface EventRow {
  id: string;
  chain: string;
  score: string;
  evidence_json: {
    counterpartyEnrichment?: Array<{
      address: string;
      isContract: boolean;
      txCount: number | null;
      activityLevel: "fresh_or_low" | "normal" | "high" | "unknown";
      nativeBalanceEth: number | null;
    }>;
  };
}

async function main(): Promise<void> {
  const result = await pool.query<EventRow>(`
    SELECT id, chain, score, evidence_json
    FROM onchain_detected_events
    WHERE evidence_json ? 'counterpartyEnrichment'
    ORDER BY score DESC, created_at DESC
    LIMIT 20
  `);

  console.log(`Found ${result.rows.length} enriched events`);

  for (const event of result.rows) {
    const counterparties = event.evidence_json.counterpartyEnrichment ?? [];

    for (const counterparty of counterparties) {
      const candidateScore = scoreCandidate(Number(event.score), counterparty);

      if (candidateScore < 50) continue;

      const reason = buildReason(counterparty);

      await pool.query(
        `
        INSERT INTO candidate_addresses (
          chain,
          address,
          discovered_from_event_id,
          reason,
          score,
          status,
          evidence_json
        )
        VALUES ($1, LOWER($2), $3, $4, $5, 'candidate', $6)
        ON CONFLICT (chain, address)
        DO UPDATE SET
          reason = EXCLUDED.reason,
          score = GREATEST(candidate_addresses.score, EXCLUDED.score),
          evidence_json = EXCLUDED.evidence_json,
          updated_at = now()
        `,
        [
          event.chain,
          counterparty.address,
          event.id,
          reason,
          candidateScore,
          JSON.stringify(counterparty),
        ],
      );

      console.log(
        `Candidate ${counterparty.address} score=${candidateScore} reason=${reason}`,
      );
    }
  }
}

function scoreCandidate(
  sourceEventScore: number,
  counterparty: {
    isContract: boolean;
    txCount: number | null;
    activityLevel: string;
    nativeBalanceEth: number | null;
  },
): number {
  let score = sourceEventScore * 0.55;

  if (counterparty.activityLevel === "fresh_or_low") score += 30;
  if (counterparty.activityLevel === "high") score += 20;
  if (counterparty.isContract) score += 10;
  if ((counterparty.nativeBalanceEth ?? 0) > 1) score += 10;

  if (counterparty.txCount !== null && counterparty.txCount <= 2) {
    score += 10;
  }

  return Math.min(100, Math.round(score));
}

function buildReason(counterparty: {
  isContract: boolean;
  activityLevel: string;
  txCount: number | null;
}): string {
  if (counterparty.isContract) {
    return `Counterparty is a contract with ${counterparty.txCount ?? "unknown"} transactions.`;
  }

  if (counterparty.activityLevel === "high") {
    return `Counterparty is a high-activity wallet with ${counterparty.txCount ?? "unknown"} transactions.`;
  }

  if (counterparty.activityLevel === "fresh_or_low") {
    return `Counterparty has little transaction history and may be a fresh or low-usage wallet.`;
  }

  return `Counterparty appeared in an enriched high-risk event.`;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
