import { pool } from "../../db/pool.js";

type Severity = "low" | "medium" | "high";

interface TxRow {
  chain: string;
  watched_address: string;
  direction: "in" | "out" | "self" | "unknown";
  tx_hash: string;
  from_address: string | null;
  to_address: string | null;
  value_wei: string | null;
  timestamp_platform: Date;
}

const ETH_DECIMALS = 18n;

// Keep these lower while developing.
// Later you can raise them.
const LARGE_OUTFLOW_ETH = 1n;
const ACTIVITY_SPIKE_TX_COUNT = 5;

export class OnchainDetector {
  async detectRecentEvents(): Promise<void> {
    const result = await pool.query<TxRow>(`
      SELECT
        chain,
        watched_address,
        direction,
        tx_hash,
        from_address,
        to_address,
        value_wei,
        timestamp_platform
      FROM raw_onchain_transactions
      WHERE timestamp_platform IS NOT NULL
      ORDER BY watched_address, timestamp_platform ASC
    `);

    console.log(`Detector fetched ${result.rows.length} transactions`);

    const grouped = groupByAddress(result.rows);

    for (const [key, txs] of grouped.entries()) {
      const [chain, watchedAddress] = key.split(":");

      if (!chain || !watchedAddress) continue;

      await this.detectLargeOutflows(chain, watchedAddress, txs);
      await this.detectExchangeOrContractOutflow(chain, watchedAddress, txs);
      await this.detectActivitySpike(chain, watchedAddress, txs);
      await this.detectDormantActivation(chain, watchedAddress, txs);
      await this.detectBurstActivity(chain, watchedAddress, txs);
      await this.detectCumulativeOutflow(chain, watchedAddress, txs);
      await this.detectNewCounterparties(chain, watchedAddress, txs);
      await this.detectFreshWalletFunding(chain, watchedAddress, txs);
    }
  }

  private async detectLargeOutflows(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const largeOutflows = txs.filter((tx) => {
      if (tx.direction !== "out") return false;
      if (!tx.value_wei) return false;

      return weiToEthWhole(BigInt(tx.value_wei)) >= LARGE_OUTFLOW_ETH;
    });

    for (const tx of largeOutflows) {
      const ethValue = weiToEthNumber(tx.value_wei ?? "0");
      const severity = getLargeOutflowSeverity(ethValue);

      await insertDetectedEvent({
        chain,
        watchedAddress,
        eventType: "large_outflow",
        title: "Large outgoing transfer detected",
        summary: `${watchedAddress} sent approximately ${ethValue.toFixed(
          2,
        )} ETH in a single transaction.`,
        severity,
        confidence: 0.9,
        metricValue: ethValue,
        evidence: {
          txHash: tx.tx_hash,
          direction: tx.direction,
          valueWei: tx.value_wei,
          valueEth: ethValue,
        },
        firstSeenAt: tx.timestamp_platform,
        lastSeenAt: tx.timestamp_platform,
      });
    }
  }

  private async detectExchangeOrContractOutflow(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const outTxs = txs.filter(
      (tx) =>
        tx.direction === "out" &&
        tx.to_address &&
        tx.value_wei &&
        weiToEthNumber(tx.value_wei) >= 1,
    );

    if (outTxs.length === 0) return;

    for (const tx of outTxs) {
      const ethValue = weiToEthNumber(tx.value_wei ?? "0");

      await insertDetectedEvent({
        chain,
        watchedAddress,
        eventType: "exchange_or_contract_outflow",
        title: "Potential exchange or contract outflow detected",
        summary: `${watchedAddress} sent approximately ${ethValue.toFixed(
          2,
        )} ETH to a destination that should be checked as a contract or high-activity address.`,
        severity: ethValue >= 10 ? "high" : "medium",
        confidence: 0.7,
        metricValue: ethValue,
        evidence: {
          txHash: tx.tx_hash,
          destinationAddress: tx.to_address?.toLowerCase(),
          valueWei: tx.value_wei,
          valueEth: ethValue,
          enrichmentRequired: true,
        },
        firstSeenAt: tx.timestamp_platform,
        lastSeenAt: tx.timestamp_platform,
      });
    }
  }

  private async detectActivitySpike(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const WINDOW_DAYS = 7;
    const THRESHOLD = 10;

    const sorted = sortByTime(txs).filter((tx) => tx.direction !== "unknown");
    if (sorted.length === 0) return;

    const latest = sorted[sorted.length - 1];
    if (!latest) return;

    const windowStart = new Date(
      latest.timestamp_platform.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000,
    );

    const recentTxs = sorted.filter(
      (tx) => tx.timestamp_platform >= windowStart,
    );

    if (recentTxs.length < THRESHOLD) return;

    const firstSeenAt = recentTxs[0]?.timestamp_platform;
    const lastSeenAt = recentTxs[recentTxs.length - 1]?.timestamp_platform;

    if (!firstSeenAt || !lastSeenAt) return;

    const severity: Severity =
      recentTxs.length >= 30
        ? "high"
        : recentTxs.length >= 15
          ? "medium"
          : "low";

    await insertDetectedEvent({
      chain,
      watchedAddress,
      eventType: "activity_spike",
      title: "Recent activity spike detected",
      summary: `${watchedAddress} had ${recentTxs.length} transactions in the last ${WINDOW_DAYS} days.`,
      severity,
      confidence: 0.8,
      metricValue: recentTxs.length,
      evidence: {
        windowDays: WINDOW_DAYS,
        txCount: recentTxs.length,
        sampleTxHashes: recentTxs.slice(0, 10).map((tx) => tx.tx_hash),
      },
      firstSeenAt,
      lastSeenAt,
    });
  }

  private async detectDormantActivation(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    if (txs.length < 2) return;

    const sorted = sortByTime(txs);

    const previous = sorted[sorted.length - 2];
    const latest = sorted[sorted.length - 1];

    if (!previous || !latest) return;

    const gapMs =
      latest.timestamp_platform.getTime() -
      previous.timestamp_platform.getTime();

    const gapDays = gapMs / (1000 * 60 * 60 * 24);

    if (gapDays < 30) return;

    await insertDetectedEvent({
      chain,
      watchedAddress,
      eventType: "dormant_activation",
      title: "Dormant wallet became active",
      summary: `${watchedAddress} showed activity after approximately ${Math.floor(
        gapDays,
      )} days without transactions.`,
      severity: "medium",
      confidence: 0.8,
      metricValue: gapDays,
      evidence: {
        previousTx: previous.tx_hash,
        latestTx: latest.tx_hash,
        gapDays,
      },
      firstSeenAt: previous.timestamp_platform,
      lastSeenAt: latest.timestamp_platform,
    });
  }

  private async detectBurstActivity(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const WINDOW_MINUTES = 10;
    const THRESHOLD = 5;

    const sorted = sortByTime(txs);

    for (let i = 0; i < sorted.length; i++) {
      const start = sorted[i];
      if (!start) continue;

      const windowEnd = new Date(
        start.timestamp_platform.getTime() + WINDOW_MINUTES * 60 * 1000,
      );

      const windowTxs = sorted.filter(
        (tx) =>
          tx.timestamp_platform >= start.timestamp_platform &&
          tx.timestamp_platform <= windowEnd,
      );

      if (windowTxs.length < THRESHOLD) continue;

      const lastTx = windowTxs[windowTxs.length - 1];
      if (!lastTx) continue;

      await insertDetectedEvent({
        chain,
        watchedAddress,
        eventType: "burst_activity",
        title: "Burst transaction activity detected",
        summary: `${windowTxs.length} transactions occurred within ${WINDOW_MINUTES} minutes.`,
        severity: windowTxs.length >= 10 ? "high" : "medium",
        confidence: 0.85,
        metricValue: windowTxs.length,
        evidence: {
          txCount: windowTxs.length,
          sampleTxs: windowTxs.slice(0, 5).map((tx) => tx.tx_hash),
        },
        firstSeenAt: start.timestamp_platform,
        lastSeenAt: lastTx.timestamp_platform,
      });

      break;
    }
  }

  private async detectCumulativeOutflow(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const outTxs = txs.filter((tx) => tx.direction === "out" && tx.value_wei);

    if (outTxs.length === 0) return;

    const totalWei = outTxs.reduce(
      (sum, tx) => sum + BigInt(tx.value_wei ?? "0"),
      0n,
    );

    const totalEth = Number(totalWei) / 1e18;

    // Lowered for development; raise later.
    if (totalEth < 1) return;

    const sorted = sortByTime(outTxs);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (!first || !last) return;

    await insertDetectedEvent({
      chain,
      watchedAddress,
      eventType: "cumulative_outflow",
      title: "Significant cumulative outflow detected",
      summary: `${watchedAddress} sent approximately ${totalEth.toFixed(
        2,
      )} ETH across ${outTxs.length} transactions.`,
      severity: totalEth >= 500 ? "high" : "medium",
      confidence: 0.9,
      metricValue: totalEth,
      evidence: {
        txCount: outTxs.length,
        totalEth,
        sampleTxHashes: sorted.slice(0, 10).map((tx) => tx.tx_hash),
      },
      firstSeenAt: first.timestamp_platform,
      lastSeenAt: last.timestamp_platform,
    });
  }

  private async detectNewCounterparties(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const counterparties = new Set<string>();

    for (const tx of txs) {
      const counterparty =
        tx.direction === "out" ? tx.to_address : tx.from_address;

      if (counterparty) {
        counterparties.add(counterparty.toLowerCase());
      }
    }

    if (counterparties.size < 5) return;

    const sorted = sortByTime(txs);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (!first || !last) return;

    await insertDetectedEvent({
      chain,
      watchedAddress,
      eventType: "new_counterparties",
      title: "High number of counterparties detected",
      summary: `${watchedAddress} interacted with ${counterparties.size} unique addresses.`,
      severity: counterparties.size >= 30 ? "high" : "medium",
      confidence: 0.7,
      metricValue: counterparties.size,
      evidence: {
        uniqueAddresses: counterparties.size,
        sampleAddresses: Array.from(counterparties).slice(0, 10),
      },
      firstSeenAt: first.timestamp_platform,
      lastSeenAt: last.timestamp_platform,
    });
  }

  private async detectFreshWalletFunding(
    chain: string,
    watchedAddress: string,
    txs: TxRow[],
  ): Promise<void> {
    const outTxs = txs.filter(
      (tx) =>
        tx.direction === "out" &&
        tx.to_address &&
        tx.value_wei &&
        weiToEthNumber(tx.value_wei) > 0,
    );

    if (outTxs.length === 0) return;

    const recipientCounts = new Map<string, number>();

    for (const tx of outTxs) {
      const recipient = tx.to_address?.toLowerCase();
      if (!recipient) continue;

      recipientCounts.set(recipient, (recipientCounts.get(recipient) ?? 0) + 1);
    }

    const likelyFreshRecipients = Array.from(recipientCounts.entries()).filter(
      ([, count]) => count === 1,
    );

    if (likelyFreshRecipients.length < 3) return;

    const sorted = sortByTime(outTxs);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (!first || !last) return;

    await insertDetectedEvent({
      chain,
      watchedAddress,
      eventType: "fresh_wallet_funding",
      title: "Possible fresh wallet funding detected",
      summary: `${watchedAddress} sent funds to ${likelyFreshRecipients.length} one-time recipient addresses.`,
      severity: likelyFreshRecipients.length >= 10 ? "high" : "medium",
      confidence: 0.65,
      metricValue: likelyFreshRecipients.length,
      evidence: {
        oneTimeRecipients: likelyFreshRecipients.length,
        sampleRecipients: likelyFreshRecipients
          .slice(0, 10)
          .map(([address]) => address),
        sampleTxHashes: sorted.slice(0, 10).map((tx) => tx.tx_hash),
      },
      firstSeenAt: first.timestamp_platform,
      lastSeenAt: last.timestamp_platform,
    });
  }
}

function groupByAddress(rows: TxRow[]): Map<string, TxRow[]> {
  const map = new Map<string, TxRow[]>();

  for (const row of rows) {
    const key = `${row.chain}:${row.watched_address.toLowerCase()}`;
    const existing = map.get(key) ?? [];

    existing.push(row);
    map.set(key, existing);
  }

  return map;
}

function sortByTime<T extends { timestamp_platform: Date }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => a.timestamp_platform.getTime() - b.timestamp_platform.getTime(),
  );
}

async function insertDetectedEvent(args: {
  chain: string;
  watchedAddress: string;
  eventType: string;
  title: string;
  summary: string;
  severity: Severity;
  confidence: number;
  metricValue: number;
  evidence: Record<string, unknown>;
  firstSeenAt: Date;
  lastSeenAt: Date;
}): Promise<void> {
  const score = calculateScore({
    severity: args.severity,
    confidence: args.confidence,
    metricValue: args.metricValue,
  });

  const intelligence = buildEventIntelligence({
    eventType: args.eventType,
    severity: args.severity,
    confidence: args.confidence,
    metricValue: args.metricValue,
    score,
    evidence: args.evidence,
  });

  const riskLevel = intelligence.riskLevel;
  const signalReason = intelligence.signalReason;
  const suggestedAction = intelligence.suggestedAction;

  await pool.query(
    `
    INSERT INTO onchain_detected_events (
      chain,
      watched_address,
      event_type,
      title,
      summary,
      severity,
      confidence,
      metric_value,
      score,
      evidence_json,
      first_seen_at,
      last_seen_at,
      risk_level,
      signal_reason,
      suggested_action
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13, $14, $15
    )
    ON CONFLICT (chain, watched_address, event_type, first_seen_at, last_seen_at)
    DO NOTHING
    `,
    [
      args.chain,
      args.watchedAddress.toLowerCase(),
      args.eventType,
      args.title,
      args.summary,
      args.severity,
      args.confidence,
      args.metricValue,
      score,
      JSON.stringify(args.evidence),
      args.firstSeenAt,
      args.lastSeenAt,
      riskLevel,
      signalReason,
      suggestedAction,
    ],
  );
}

function getRiskLevel(score: number): "low" | "medium" | "high" | "critical" {
  if (score >= 90) return "critical";
  if (score >= 75) return "high";
  if (score >= 50) return "medium";
  return "low";
}

function weiToEthWhole(wei: bigint): bigint {
  return wei / 10n ** ETH_DECIMALS;
}

function weiToEthNumber(wei: string): number {
  return Number(BigInt(wei)) / 1e18;
}

function getLargeOutflowSeverity(ethValue: number): Severity {
  if (ethValue >= 1000) return "high";
  if (ethValue >= 100) return "medium";
  return "low";
}

function calculateScore(args: {
  severity: Severity;
  confidence: number;
  metricValue: number;
}): number {
  let base = 0;

  if (args.severity === "high") base = 80;
  else if (args.severity === "medium") base = 50;
  else base = 20;

  const confidenceBoost = args.confidence * 20;
  const metricBoost = Math.log10(args.metricValue + 1) * 10;

  const rawScore = base + confidenceBoost + metricBoost;

  return Math.min(100, Math.max(0, Math.round(rawScore)));
}

function buildEventIntelligence(args: {
  eventType: string;
  severity: Severity;
  confidence: number;
  metricValue: number;
  score: number;
  evidence: Record<string, unknown>;
}): {
  riskLevel: "low" | "medium" | "high" | "critical";
  signalReason: string;
  suggestedAction: string;
} {
  const riskLevel = getRiskLevel(args.score);
  const confidencePct = Math.round(args.confidence * 100);

  switch (args.eventType) {
    case "large_outflow":
      return {
        riskLevel,
        signalReason: `A single outgoing transfer of approximately ${args.metricValue.toFixed(
          2,
        )} ETH was detected with ${confidencePct}% confidence.`,
        suggestedAction:
          args.score >= 75
            ? "Review the destination address, check whether it is an exchange or contract, and monitor for follow-up transfers."
            : "Monitor the destination address and compare this transfer against the wallet's normal outgoing activity.",
      };

    case "activity_spike":
      return {
        riskLevel,
        signalReason: `The wallet produced ${args.metricValue} recent transactions, suggesting activity above the configured monitoring threshold.`,
        suggestedAction:
          "Review the transaction cluster and check whether activity is caused by normal operations, contract interaction, or abnormal wallet behavior.",
      };

    case "dormant_activation":
      return {
        riskLevel,
        signalReason: `The wallet became active after approximately ${Math.floor(
          args.metricValue,
        )} days without observed transactions.`,
        suggestedAction:
          args.score >= 75
            ? "Inspect the latest transaction and monitor the wallet closely for additional movement."
            : "Track whether this is a one-off transaction or the start of renewed wallet activity.",
      };

    case "burst_activity":
      return {
        riskLevel,
        signalReason: `${args.metricValue} transactions occurred in a short time window, indicating burst-like wallet behavior.`,
        suggestedAction:
          "Inspect the grouped transaction hashes in evidence_json and check whether the burst represents swaps, transfers, contract calls, or automated behavior.",
      };

    case "cumulative_outflow":
      return {
        riskLevel,
        signalReason: `The wallet sent approximately ${args.metricValue.toFixed(
          2,
        )} ETH across multiple outgoing transactions.`,
        suggestedAction:
          args.score >= 75
            ? "Review all outgoing transactions, identify recipient clusters, and monitor whether funds continue moving downstream."
            : "Compare cumulative outflow against the wallet's historical baseline before escalating.",
      };

    case "new_counterparties":
      return {
        riskLevel,
        signalReason: `The wallet interacted with ${args.metricValue} unique counterparties, which may indicate distribution, aggregation, operational wallet activity, or increased network interaction.`,
        suggestedAction:
          "Review sample counterparties in evidence_json and check whether they are exchanges, contracts, newly created wallets, or recurring related addresses.",
      };

    case "fresh_wallet_funding":
      return {
        riskLevel,
        signalReason: `The wallet sent funds to ${args.metricValue} one-time recipient addresses, which may indicate fresh wallet funding or distribution activity.`,
        suggestedAction:
          "Review the recipient wallets and check whether they remain inactive, forward funds, or interact with exchanges/contracts.",
      };

    case "exchange_or_contract_outflow":
      return {
        riskLevel,
        signalReason: `The wallet sent approximately ${args.metricValue.toFixed(
          2,
        )} ETH to an external destination address that requires classification.`,
        suggestedAction:
          "Run counterparty enrichment to determine whether the destination is a contract, exchange-like wallet, high-activity wallet, or fresh wallet.",
      };

    default:
      return {
        riskLevel,
        signalReason: `${args.eventType} detected with ${args.severity} severity, ${confidencePct}% confidence, and metric value ${args.metricValue}.`,
        suggestedAction:
          args.score >= 75
            ? "Review the event evidence and monitor this wallet for follow-up activity."
            : "Keep monitoring this wallet and compare with future activity.",
      };
  }
}
